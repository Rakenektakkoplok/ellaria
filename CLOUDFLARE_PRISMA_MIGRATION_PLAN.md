# Cloudflare Workers migration plan

Status: implementation in progress on `feature/cloudflare-workers-compat`; production deployment remains on Vercel.
Branch: `feature/cloudflare-workers-compat`
Baseline reviewed: `a087b7442023b9a612f5792b81c253bcb772cede`
Date: 2027-01-02

## Goal and invariants

Make the Cloudflare Worker runtime a supported deployment target without breaking the existing Vercel production path.

The following are hard constraints throughout the migration:

- Vercel remains the production deployment until a separate cutover decision.
- Keep the existing Neon Postgres database and data. No database reset, schema rewrite, migration deletion, or destructive data operation.
- Keep current storage objects and storage provider. Validate R2/B2 access without moving objects.
- Preserve current application behavior, authorization, transaction atomicity, payment/reward semantics, and API response contracts.
- Preserve the Vercel Prisma connection URL behavior (`connection_limit=1`, `pool_timeout=20`) unless separately measured and approved.
- Keep `scripts/deploy-migrations.cjs` production-only Vercel behavior unchanged. Cloudflare builds must not run production migrations.
- Do not expose secrets in source, logs, or browser bundles.
- No build, test, lint, typecheck, preview, or deployment until all implementation commits are complete and the user authorizes the agreed verification stage.
- Do not trigger Vercel or Cloudflare deployment for documentation-only or intermediate source commits. The user wants deployment reserved until the UI work and an intentional verification/deployment stage.

## Current verified baseline

- Next.js 15.5.31; React 18.2.0.
- Prisma CLI and `@prisma/client` 5.14.0.
- `prisma/schema.prisma` uses `prisma-client-js`; no driver-adapter preview feature.
- `package.json` does not declare `pg`, `@prisma/adapter-pg`, or `@types/pg`; repository tree has no lockfile.
- `lib/db/prisma.ts` exports a module-global PrismaClient singleton.
- OpenNext Cloudflare adapter 1.21.2; Wrangler 4.177.0.
- Wrangler config already contains `nodejs_compat`, Hyperdrive binding `HYPERDRIVE`, Images binding, and Worker self-reference.
- Hyperdrive config is `ellaria-neon`; do not change its ID or production settings as part of source migration.
- The normal Vercel build invokes the guarded migration script, Prisma generate, then Next build. Cloudflare uses the separate OpenNext build script.

## Build isolation correction (committed)

The branch's `next.config.js` previously called `initOpenNextCloudflareForDev()` unconditionally while Next.js loads its config. OpenNext documents this helper as integration for the Next.js development server so local bindings are available during `next dev`. The unconditional call also caused Wrangler's local platform proxy to initialize during Vercel Preview's `next build`, which matches the observed missing local Hyperdrive connection-string failure.

The call is now guarded by `process.env.NODE_ENV === 'development'`. This keeps local Next.js development integration while avoiding local Wrangler/Hyperdrive setup during production builds. This is a source-level correction only; it has not yet been build-verified, and no local or production connection string was added. The next authorized verification stage must confirm both Vercel Preview's normal Next build and the OpenNext Cloudflare build.

Cloudflare's `localConnectionString` / `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` is for local Worker development. Do not set it to a production Neon credential merely to make a Vercel build pass. Keep local development credentials outside Git and use an appropriately isolated database when local Hyperdrive testing is later authorized.

## Blocking architecture decisions

### 1. Prisma client generation and driver

Do not assume Prisma 5.14.0 is Worker-compatible simply because driver adapters were introduced in an earlier Prisma release. The current official Worker/OpenNext examples use a Worker-targeted generated client and request-scoped adapter-backed clients. Hyperdrive requires a sufficiently recent node-postgres driver (`pg >= 8.16.3`).

Before changing dependencies, record and verify the exact compatible versions of:
- `prisma`
- `@prisma/client`
- `@prisma/adapter-pg`
- `pg`
- any required type packages

The Prisma CLI and client must remain version-aligned. Review the upgrade against Vercel, existing migrations, NextAuth, generated types, and the current schema. Do not install an unpinned latest adapter into the current Prisma 5.14 application.

### Version target and generator decision (updated 2027-01-02)

**Selected target: Prisma 7, using the `prisma-client-js` generator for the initial Next.js 15 / OpenNext migration.**

Prisma 8 is the current major release, but its ORM architecture changes are outside this compatibility project. Prisma 7 is the deliberate target because it preserves the generated-client query API more closely while providing a documented Cloudflare PostgreSQL adapter path. Keep this as a pinned, coordinated upgrade; do not install `latest`.

The generator choice is now explicitly resolved:
- Keep `provider = "prisma-client-js"`.
- Do not set a custom generator `output`.
- Continue importing the generated client from `@prisma/client`.
- Do not add dual Node/Worker generated outputs or rewrite application imports.
- OpenNext 1.20.15+ patches this generated client for Workerd.
- Do not switch to Prisma 7's newer `prisma-client` generator on this Next.js 15 webpack build: it emits WASM and OpenNext documents that Next.js 15 requires the Turbopack build path for that generator.

This is a compatibility decision for the current stack, not a universal recommendation. Reassess only after a planned Next.js/Turbopack upgrade.

### Verified compatibility constraints for the Prisma 7 step

- Keep `prisma`, `@prisma/client`, and `@prisma/adapter-pg` on the same exact Prisma 7 patch release.
- Verify the adapter's exact peer/dependency metadata before editing package files.
- Pin `pg` at or above Hyperdrive's documented minimum, 8.16.3.
- Prisma 7 requires a PostgreSQL driver adapter for both Vercel and Cloudflare clients; the existing Prisma 5-style `new PrismaClient()` construction cannot simply remain unchanged.
- Preserve Vercel's current pooled runtime URL and unpooled migration URL semantics. Configure the Vercel adapter pool explicitly to preserve its existing connection budget.
- Prisma 7 moves CLI connection configuration to `prisma.config.ts`. Preserve the production-only migration guard and ensure Cloudflare builds never run production migrations.
- Do not change the repository's module format or generated import paths for this initial approach.
- Do not alter the schema or migration history merely to enable the Worker runtime.

### Request-scoped Worker client requirements

- Obtain `env.HYPERDRIVE.connectionString` through OpenNext's active request context.
- Create the Worker adapter/client within the request/render scope; never cache it in module-global state.
- OpenNext's documented React `cache()` pattern is scoped to a Server Component render/request and is not a global client cache.
- Use `maxUses: 1` for the Worker-side pg connection as shown in the OpenNext Hyperdrive example, then implement cleanup only in a way consistent with the adapter and request lifecycle.
- Never disconnect before pending queries or transactions complete.
- Keep Vercel's warm Node client separate and do not close it after every request.
- All routes and indirect service calls must receive the correct runtime client; transaction callbacks must pass their transaction client to nested helpers.

### ESM and repository-config migration gate (verified 2027-01-02)

Prisma ORM 7 is ESM-first and its upgrade guide requires the application package to declare `"type": "module"`. Ellaria currently has no package-level module type and contains CommonJS configuration files:

- `next.config.js` uses `require()` and `module.exports`.
- `postcss.config.js` uses `module.exports`.
- `scripts/deploy-migrations.cjs` is already explicitly CommonJS and can remain `.cjs`.
- TypeScript already uses `module: "esnext"` and `moduleResolution: "bundler"`, so the main TypeScript compiler mode is already aligned with the ESM direction.

Do not add `"type": "module"` by itself. Before the Prisma 7 package upgrade, convert the Next.js and PostCSS configs to supported ESM config formats (or another explicitly supported CommonJS format), review every remaining `.js` config/script that relies on CommonJS globals, and preserve the migration guard's execution semantics. Verify that Next.js 15.5.31 and OpenNext 1.21.2 accept the selected config filenames before changing them.

Prisma 7.10.1 is the current stable patch surfaced by the package metadata at this checkpoint. The coordinated package set must be:
- `prisma@7.10.1`
- `@prisma/client@7.10.1`
- `@prisma/adapter-pg@7.10.1`
- `pg` pinned to a verified release at or above Hyperdrive's 8.16.3 minimum
- `@types/pg` as a development dependency if required by the resolved driver typings

No dependency has been upgraded yet. This gate is intentionally ahead of code changes because changing package module semantics without converting config files would break the existing Next.js/PostCSS configuration. Keep the existing migration script's Vercel-production-only guard and do not execute migrations during this work.

References:
- https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7
- https://www.npmjs.com/package/@prisma/adapter-pg

### 2. Runtime-specific database provider

The current exported singleton cannot simply be replaced by a Cloudflare request-context client. Hundreds of route/service paths rely on the existing import, and some own interactive transactions.

Required target design:
- Vercel continues using a cached native Prisma client with its existing URL/pool settings.
- Cloudflare obtains `env.HYPERDRIVE.connectionString` from OpenNext's `getCloudflareContext()` only inside an incoming request; do not resolve bindings at module evaluation.
- Create the PostgreSQL driver/client for the current Worker invocation. Cloudflare documents that Worker-side DB clients are invocation-scoped and are garbage-collected at request end; Hyperdrive retains and pools the origin connections. Do not call `end()`/disconnect as a request-finalizer unless the exact driver/adapter contract requires it.
- Do not cache a request-bound Worker client in module-global state or reuse it across unrelated requests. OpenNext's documented React `cache()` pattern is only a per-render/request memoization option for Server Components, not a process-global client singleton.
- Use `getCloudflareContext({ async: true })` only where the OpenNext static-generation API requires async context; if a page needs the incoming request's binding, force dynamic rendering before reading context. Build-time context must never be mistaken for request-time secrets or Hyperdrive.
- Hyperdrive's recommended driver is `pg`; it provides connection pooling at the edge/origin boundary. Keep the Worker-side adapter client ephemeral and let Hyperdrive pool the origin connections.
- Define a typed database contract for ordinary queries and transaction clients.
- Propagate the active transaction client through nested service calls; do not silently open a second client or transaction inside an existing transaction.
- Define cleanup/disconnect behavior that is correct for Workers and does not terminate a client before awaited work completes.

The provider API must be designed before changing `lib/db/prisma.ts`. Do not leave mixed call sites where some code uses the new provider and other code silently uses a global Prisma singleton on Workers.

### 3. Transaction-sensitive services

Migrate and preserve these flows as complete units:

- Wallet balance, mirrored user Coins, and ledger writes.
- Mission claim and all associated Coins/EXP/inventory/frame/title/banner rewards.
- Leaderboard rebuild, VIP rewards, and notification writes.
- Messaging streak Serializable transaction and its P2034 retry behavior.
- Payment approval/webhook/status changes and reward grants.
- VIP Serializable transaction and notification behavior.
- Brute-force protection's PostgreSQL advisory transaction lock. The lock must execute through the same transaction client/connection as the protected attempt update.
- Notification preference checks. A caller already inside a transaction must pass that transaction client into the helper.

Do not move network requests into long database transactions. Keep post-commit mission notification behavior post-commit.

### 4. Authentication

Authentication is a separate migration unit but depends on the database provider contract.

Current dependencies include:
- module-level NextAuth v4 `authOptions` and PrismaAdapter construction;
- Credentials authorization using global Prisma;
- brute-force checks using global Prisma;
- JWT callback database lookup for roles/profile/Coins/EXP and sessionVersion;
- module-level GET/POST NextAuth handler.

Migrate these together. Preserve credentials login, password verification, banned-user handling, session refresh, sessionVersion invalidation, and GET/POST behavior. The current JWT strategy does not remove the database dependency in authorize/JWT callbacks. Middleware's JWT-only maintenance gate must be validated separately.

### 5. Application call sites

The previous audit identified direct Prisma use in 170 API route files (direct or shared-service inventory), 15 server-rendered app modules, and 16 shared library modules. The complete inventory is in `CLOUDFLARE_WORKERS_AUDIT.md`.

Migrate all direct and indirect database consumers, not just the modules that import Prisma directly. Keep database access in server boundaries; do not move Prisma into client components.

Rendering context needs explicit handling:
- Request-time dynamic pages can use the request-scoped provider.
- Profile/admin/founder/moderator/series routes need their actual rendering context confirmed.
- `app/sitemap.ts` must not blindly use a request-only Cloudflare context during static/build invocation. Choose and document a supported dynamic or generated sitemap strategy while preserving Vercel behavior.

### 6. External integrations

These are independent runtime gates; do not silently disable features to make a Worker bundle compile.

| Integration | Current implementation | Required work |
|---|---|---|
| Redis | `ioredis` client constructed at module evaluation when configured | Verify Worker protocol/client and lifecycle; if incompatible, add an isolated Worker-compatible REST path and preserve Vercel behavior plus uncached fallback. |
| Image optimization | Native `sharp` statically imported by optimizer | Keep Sharp for Vercel if needed; provide a Worker-compatible service or WASM path preserving resize, format, quality, metadata, and validation. |
| Ably | Lazy module-cached `@ably/pubsub-server` client | Verify Worker transport, crypto, lifecycle, and private-channel authorization. Never expose server API key. |
| Storage | Lazy R2/B2 provider selected from process environment | Resolve Worker bindings/config in request context where required; validate upload/download/delete and signed URL flows separately. Do not migrate objects. |
| NextAuth middleware | NextAuth v4 JWT middleware | Verify exact Next.js/OpenNext Worker behavior independently from database/auth callback work. |

## Implementation sequence and completion gates

1. **Dependency and generator proof** — confirm exact package metadata and version alignment; document the selected Prisma generation approach and Vercel impact. No package edits until this gate is resolved.
2. **Provider contract** — implement and document runtime detection, Vercel compatibility, Worker request-context access, client lifecycle, and transaction typing.
3. **Transaction services** — migrate transaction-owning services and their callers; preserve lock, isolation, retry, and notification semantics.
4. **Authentication** — migrate Credentials, brute-force, JWT refresh, adapter, and route lifecycle as one unit.
5. **API routes and shared services** — complete all direct and indirect consumers; preserve authorization and response contracts.
6. **Pages and metadata** — migrate server-rendered pages/layouts and explicitly resolve sitemap rendering.
7. **External integrations** — implement and validate Redis, image, Ably, and storage Worker paths without disabling Vercel paths.
8. **Source review** — inspect diff and search for remaining direct global Prisma imports, unsupported native imports, and module-global request-bound clients. Commit all planned source changes.
9. **Authorized verification** — only after user approval, run builds/tests/type checks and isolated Cloudflare preview. Use non-production/read-only database checks first, then representative auth, transaction, image, storage, and realtime checks. No production cutover without a separate explicit decision.

## Definition of done

The migration is not complete until:
- all direct and indirect database call sites use the correct runtime provider;
- no Worker request-bound client is held in module-global state;
- all transaction boundaries, advisory locks, isolation levels, and retry semantics are preserved;
- auth flows and session invalidation are verified;
- Worker paths exist for Redis/image/realtime/storage or the affected capability has an explicitly approved alternative;
- Vercel continues to use its existing supported path;
- Cloudflare build/preview and representative runtime checks pass after authorization;
- no production DB, storage, DNS, secret, or deployment setting was changed without explicit approval.

## Official references

- Prisma ORM release status (Prisma 8 current; Prisma 7 support): https://www.prisma.io/docs/orm/release-status
- Prisma ORM 7 Cloudflare Workers guide: https://www.prisma.io/docs/orm/v7/prisma-client/deployment/edge/deploy-to-cloudflare
- Prisma ORM 7 migration guide: https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7
- Prisma ORM 8 migration guide: https://www.prisma.io/docs/guides/upgrade-prisma-orm/postgresql
- Prisma ORM 8 route-by-route migration guide: https://www.prisma.io/docs/guides/upgrade-prisma-orm/postgresql-incremental
- OpenNext Cloudflare database guide: https://opennext.js.org/cloudflare/howtos/db
- OpenNext Cloudflare local development: https://opennext.js.org/cloudflare/get-started
- Cloudflare Hyperdrive local development: https://developers.cloudflare.com/hyperdrive/configuration/local-development/
- Cloudflare Hyperdrive PostgreSQL requirements: https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/

- OpenNext Cloudflare bindings and request/static context: https://opennext.js.org/cloudflare/bindings
- OpenNext Cloudflare database lifecycle guidance: https://opennext.js.org/cloudflare/howtos/db
- Prisma ORM 7 connection pool configuration: https://www.prisma.io/docs/orm/v7/prisma-client/setup-and-configuration/databases-connections/connection-pool
- Cloudflare Hyperdrive connection lifecycle: https://developers.cloudflare.com/hyperdrive/concepts/connection-lifecycle/
- Cloudflare Hyperdrive connection pooling: https://developers.cloudflare.com/hyperdrive/concepts/connection-pooling/
- Prisma ORM 7 generator reference (runtime and moduleFormat): https://www.prisma.io/docs/orm/v7/prisma-schema/overview/generators


## Implementation progress update (2027-01-02)

The original sequence above has been partially implemented on `feature/cloudflare-workers-compat`: Prisma 7 ESM/adapter migration, request-scoped Hyperdrive provider, API route migration, 15 DB-backed server-rendered modules, transaction-aware service injection, Worker REST cache/rate-limit paths, Cloudflare Images watermarking, native R2 provider source, and Web Crypto Direct Message presigning.

Remaining gates before calling the migration complete:
1. Confirm the existing R2 bucket name and obtain explicit approval to add the `ELLARIA_BUCKET` binding; configure R2 secrets separately through Cloudflare without exposing them in chat.
2. Audit all API routes, indirect service imports, auth middleware, background jobs, and any remaining Node-only dependencies.
3. Resolve the repository's package-lock strategy and installable Prisma 7 dependency graph.
4. Finish source changes, then request authorization for build/test/typecheck and isolated Cloudflare preview. Do not merge or deploy production without separate approval.


## Full API route source inventory (2027-01-02)

A fresh content-level scan of all 169 `app/api/**/route.ts` files is complete:

- **168 route files** use `withRuntimePrisma` for request-scoped Cloudflare/Vercel database selection.
- The remaining `/api/translator/chapters` route is an intentional HTTP 410 response and has no database access.
- No API route file retains a static import from `@/lib/db/prisma` or a direct `prisma.` reference.
- No API route declares `runtime = 'nodejs'`.
- No API route statically imports Sharp, ioredis, Node filesystem/path modules, or AWS S3 SDK modules. Node-only storage and S3 helpers are loaded dynamically behind runtime selection.
- A malformed duplicate closing brace in `app/api/messages/[messageId]/route.ts` was found during this scan and corrected.

This confirms **source-level database-provider coverage for all API route files**, not successful Worker execution. The remaining verification risks are indirect package/runtime compatibility, R2 binding/secrets, Prisma package installation/lockfile, and transaction/runtime behavior. No build, test, lint, typecheck, preview, migration, or deployment was run.
