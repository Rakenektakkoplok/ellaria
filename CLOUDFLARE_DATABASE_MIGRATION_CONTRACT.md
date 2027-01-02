# Cloudflare Database Migration Contract

Status: provider design checkpoint; initial auth dependency-injection groundwork is committed, but no Cloudflare database provider is active.

Target branch: `feature/cloudflare-workers-compat`

## Purpose

Define the database access and transaction contracts that must be satisfied before Ellaria can run on Cloudflare Workers without changing the existing Vercel production behavior. This is not an implementation claim and does not authorize production configuration, database, migration, or deployment changes.

## Confirmed current behavior

- `lib/db/prisma.ts` exports one module-global `PrismaClient` and stores it on `globalThis`.
- `lib/auth/auth.ts` imports that singleton at module scope, builds a Prisma adapter at module scope, and uses the same client in Credentials authorization and JWT refresh callbacks.
- `app/api/auth/[...nextauth]/route.ts` creates one NextAuth handler at module scope.
- Wallet, missions, leaderboard, messaging streak, payments, brute-force protection, and VIP services use interactive transactions.
- Several transactional paths call helpers that independently import the global Prisma singleton.
- `shouldSendNotification` always reads notification preferences through the global client. It is called from transactional code in payment processing and from service flows surrounding transactions.
- `BruteForceProtection.consumeAttempt` uses PostgreSQL transaction-scoped advisory locks. The lock and subsequent attempt count/insert must remain on the same transaction connection.
- Wallet operations update both `coinWallet` and `user.coins`, and write a `coinTransaction` record atomically.
- Payment processing changes payment state and grants Coins in one transaction. External provider verification must remain outside long-running database transactions.

## Required provider contract

The implementation must not replace the global singleton with a Worker client that is also global.

The provider layer must support these distinct operations:

1. **Vercel runtime:** preserve the existing native Prisma client behavior and current connection URL handling.
2. **Cloudflare request runtime:** obtain the Hyperdrive connection string from the active request's Cloudflare environment and create a client whose lifecycle is bounded to that request/runtime context.
3. **Explicit transaction propagation:** service functions participating in an existing transaction must accept and use the caller's transaction client rather than silently opening a second connection.
4. **Non-transactional service entry points:** obtain a runtime-appropriate database client from the provider.
5. **Static/build-time contexts:** never assume a request-bound Cloudflare context exists during build or static metadata generation. Each DB-backed route/metadata function must have an explicit rendering/runtime decision.

A generic proxy that hides asynchronous request-context acquisition behind a synchronous `prisma` object is not an acceptable shortcut unless its behavior is proven across all Next.js execution contexts.

## Transaction propagation requirements

### Wallet and missions

- Keep `addCoinsInTransaction` transaction-client based.
- Wallet balance, user balance, and ledger record must commit or roll back together.
- Mission completion must atomically claim the mission and grant all configured rewards.
- Notification preference reads may occur before the transaction, or use a transaction-aware helper that receives the active transaction client. They must not escape the transaction accidentally.

### Payments

- Keep payment status transition and wallet grant atomic.
- Preserve idempotency when callbacks or status checks are repeated.
- Keep provider network calls outside database transactions.
- Refactor `shouldSendNotification` usage so a preference read cannot silently use a second global client from inside payment processing.
- Preserve manual approval/rejection semantics and current authorization checks.

### Brute-force protection

- Advisory lock, count, insert/delete must all use the same transaction client and connection.
- Do not replace the advisory lock with an in-memory lock; it must coordinate across Worker instances.
- Verify the selected PostgreSQL driver supports the existing raw SQL and transaction semantics.

### Leaderboard, streaks, VIP

- Preserve existing isolation levels and retry behavior.
- Find and eliminate nested global-client lookups inside transactions.
- Do not downgrade Serializable transactions or remove the P2034 retry path without a separate correctness analysis.
- Notification preference checks should be explicit about whether they happen before or within the transaction.

## Authentication is a separate migration unit

Authentication cannot be migrated by changing only the Prisma import.

The current auth module has module-level `authOptions`, a module-level Prisma adapter, Credentials authorization DB calls, brute-force calls, and JWT callback DB refreshes. The route also creates a module-level NextAuth handler.

A safe migration must design request/runtime-aware auth construction as one unit and verify:

- Credentials login and invalid-password behavior.
- Brute-force attempt reservation and successful-attempt clearing.
- Banned/deleted account handling.
- Role aggregation and refresh.
- Coins, EXP, level, avatar, and username refresh.
- `sessionVersion` invalidation.
- Session and logout behavior.
- Prisma adapter behavior if OAuth/account linking is enabled in the future.

The adapter must use the same runtime-appropriate provider strategy; it must not retain a hidden reference to a Vercel-only or stale global client.

## Dependency gate

Before changing dependencies:

- Verify the exact `@prisma/adapter-pg` release matching the repository's Prisma CLI/client version.
- Verify peer dependency metadata and its transitive `pg` range.
- Verify the selected `pg` version meets Cloudflare Hyperdrive requirements.
- Keep Prisma CLI, Prisma Client, and adapter versions aligned.
- Do not upgrade Prisma as a Cloudflare-only shortcut because the same package set serves Vercel production.
- Do not create a lockfile or dependency change until package compatibility and the repository's package-manager convention are established.

## Implementation sequence

1. Verify adapter package metadata and driver requirements.
2. Define provider API and request lifecycle without changing existing callers.
3. Refactor transaction-aware helper signatures and transaction call graph.
4. Migrate auth as a cohesive unit.
5. Migrate direct Prisma service imports and indirect service consumers.
6. Migrate server-rendered pages and metadata with explicit runtime decisions.
7. Audit Redis, Sharp, Ably, storage, and other Worker runtime integrations independently.
8. Only after all source commits are complete, perform the separately agreed verification stage. Do not run builds, tests, previews, or deployments before that stage is authorized.

## Safety boundaries

- Keep Vercel as production.
- Do not change Cloudflare build settings, Worker production state, DNS, secrets, database configuration, or storage backend.
- Do not alter or run Prisma migrations.
- Do not run build, test, lint, typecheck, preview, or deployment commands during the source-migration phase.
- Treat a documentation/design checkpoint as progress, not as proof that Cloudflare compatibility is complete.

## Prisma 7 client-generation decision (verified against the v7 generator reference)

Prisma ORM 7 supports one or more generator blocks in a single schema. This makes two runtime-specific generated clients a supported design option after the coordinated Prisma 7 upgrade:

- **Node client:** `provider = "prisma-client"`, explicit output such as `../src/generated/prisma-node`, `runtime = "nodejs"`.
- **Worker client:** `provider = "prisma-client"`, a different explicit output such as `../src/generated/prisma-worker`, `runtime = "workerd"` (Cloudflare is also accepted as an alias).

Both clients must be generated from the same canonical `prisma/schema.prisma`; do not maintain duplicated schemas or separate migration histories. The generator's `output` is required in Prisma 7. Module format must be selected deliberately for each output based on the actual Next.js/OpenNext bundling path; do not assume the repository-wide module type should change.

This is a **post-upgrade target**, not a change that can safely be applied to the current Prisma 5.14 manifest. Do not add a second generator or generated import paths before the Prisma CLI/client upgrade has been completed as one compatible dependency change.

### Adapter and provider implications

Prisma 7 requires a driver adapter for both runtime clients. The Vercel Node path therefore also needs an explicit PostgreSQL adapter; it cannot simply keep constructing the current Prisma 5-style client without an adapter. Preserve the current Vercel connection URL behavior and deliberately configure the pg pool to avoid multiplying connections across warm serverless instances.

The Cloudflare path must construct the Worker client from the active request's Hyperdrive binding connection string. It must not read a Vercel-only process environment variable, store a request-bound client in module-global state, or reuse a Node-generated client in the Worker runtime.

### Caller migration consequence

The current code imports a synchronous module-global `prisma` singleton from shared modules. Cloudflare context acquisition is asynchronous and request-bound. A provider that returns a runtime-specific client must therefore be introduced together with a caller migration strategy; a synchronous proxy that hides asynchronous context lookup is not accepted.

The migration must keep a transaction client as the sole database handle for every operation inside a transaction callback. Service entry points may receive an explicit database dependency, while transaction-only helpers must continue receiving the transaction client. Do not make nested helper calls silently acquire another runtime client.

### Required checkpoints before implementation

1. Confirm exact Prisma 7 CLI, client, `@prisma/adapter-pg`, and `pg` versions and peer ranges as one aligned set.
2. Confirm both generated clients can be emitted from the single schema and imported by the current Next.js 15 / OpenNext build graph without bundling the wrong runtime into either target.
3. Define and migrate the async/request-bound provider contract before changing auth or mass-replacing imports.
4. Preserve Vercel pool limits explicitly when replacing the current Prisma 5 singleton with the Prisma 7 Node adapter.
5. Keep generated outputs out of hand-edited source control unless the repository's build/deploy convention specifically requires committing them.

Reference: https://www.prisma.io/docs/orm/v7/prisma-schema/overview/generators



## Updated runtime and dependency decision (2027-01-02)

### Prisma version policy

Prisma ORM 8 is now the current release (published 2026-12-22), while Prisma ORM 7 remains supported through 2028-06-22. Do not use an unpinned `prisma` install or `latest` in this repository. The selected migration baseline remains **Prisma 7**, with exact matching versions for `prisma`, `@prisma/client`, and `@prisma/adapter-pg`. This is an intentional compatibility target, not a claim that v7 is the newest release. Prisma 8's changed ORM architecture must be assessed separately rather than mixed into this migration.

Prisma 7's generated `prisma-client` generator requires explicit output paths. The intended single-schema layout remains two generated clients:
- Node runtime output for Vercel.
- `workerd` runtime output for Cloudflare.

Both outputs must come from the same schema and migration history. Keep all runtime imports explicit so a Worker bundle cannot accidentally pull in the Node client. Keep the Prisma CLI/client/adapter versions aligned; do not update dependencies until a complete compatible package set and package-manager convention are established.

### Hyperdrive driver requirements

Cloudflare's current Hyperdrive guidance sets `pg@8.16.3` as the minimum supported node-postgres version and recommends `pg` for PostgreSQL access. The existing `wrangler.jsonc` already has `nodejs_compat`, a compatibility date of `2026-12-17`, and the existing `HYPERDRIVE` binding. Do not change the binding ID or Worker settings as part of source migration.

When adding the adapter, explicitly pin `pg` to a verified version at or above `8.16.3`; do not rely on an unconstrained transitive dependency. Verify the exact peer/dependency metadata of the chosen Prisma 7 adapter release before editing the manifest.

### Worker client lifetime

Cloudflare's Prisma Worker guidance warns against reusing a module-global pooled Prisma client/socket across requests. The Worker database client must be created from the active request's `env.HYPERDRIVE.connectionString`, used only for that request, and closed after the request. In the OpenNext integration, confirm the supported request-context API and its execution-context `waitUntil` lifecycle before implementing cleanup. Do not use a module-level cache, `globalThis` singleton, or a synchronous proxy for the request-bound Worker client.

The Vercel Node client remains a separate warm-instance client with an explicitly bounded pool. Do not close the Vercel client after each request.

### Route migration scope

The branch tree currently contains **169 API route handlers** under `app/api/**/route.ts`. The initial scan confirms that direct Prisma imports are present across the API surface. Migrating only shared service entry points does not activate Cloudflare DB access: every direct Prisma route and every indirect service call must receive the runtime-selected client. Server components, metadata, server actions, auth, scheduled/background tasks, and middleware require separate treatment; do not assume the 169 API handlers are the complete database call graph.

No database route should be switched to the Worker provider until the route's full call graph has been migrated, including transaction-only helpers and notification/preferences helpers.

## Initial auth injection groundwork (source-only)

The following groundwork is now committed on the target branch:

- `BruteForceProtection.consumeAttempt`, `recordAttempt`, and `getRemainingAttempts` accept an explicit Prisma client, while preserving the existing singleton as the default for unchanged callers.
- `createAuthOptions(db)` builds Credentials authorization and JWT refresh callbacks against the supplied client. The existing exported `authOptions` remains backed by the current Vercel singleton.
- `createAuthHandler(db)` exposes a handler factory; the current route still constructs its module-level Vercel handler from the existing singleton.

This is deliberately **not** a Cloudflare-ready auth route yet. The current route still uses the Vercel singleton. A Worker route must wait until the request-bound provider exists, and must create its handler with that request's client. The explicit db type is still the current Prisma 5 client type and must be migrated to the selected Prisma 7 generated-client types during the aligned dependency upgrade.

No login behavior, credential policy, advisory-lock SQL, or production session configuration was intentionally changed. These changes have not been build- or test-verified because verification remains held until the source-migration phase is complete.


## Additional service entry points made database-injectable

The optional-client pattern has now also been applied to:

- `lib/coins/wallet.service.ts`: wallet reads, balance checks, add/remove/transfer/refund operations accept an explicit root client. Transactional coin ledger writes remain on the callback's `tx` client.
- `lib/users/is-active-user.ts`: active-user lookup accepts an explicit client.
- `lib/missions/mission.service.ts`: mission progression/completion accepts and propagates the same client to active-user checks and notification preference lookup. Rewards remain in the existing transaction.
- `lib/leaderboard/leaderboard.service.ts`: rebuild and read entry points accept an explicit client. All rebuild mutations and VIP rewards remain on the transaction client.
- `lib/vip/vip.service.ts`: lookup, grant, and expiry entry points accept an explicit client. VIP grants retain Serializable isolation; notification preference is checked with the supplied root client before the transaction as before.
- `lib/messages/streak.ts`: streak update accepts an explicit client. Its Serializable transaction and bounded P2034 retry loop remain intact.
- `lib/payments/payment.service.ts`: create, webhook, status, manual approval/rejection, and internal settlement paths accept and propagate an explicit client. Provider network calls remain outside interactive database transactions.

The optional parameter is appended to public method signatures to preserve existing call sites. Existing callers still default to the Vercel singleton; these changes do not switch any request to Cloudflare automatically.
