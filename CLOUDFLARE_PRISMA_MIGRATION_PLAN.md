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

### Version target decision (updated 2027-01-02)

Prisma ORM 8.0.1 is now the current release (published 2026-12-22), so the earlier wording that treated Prisma 7 as the latest path is outdated. Prisma 8 is not a drop-in upgrade: it removes the generated `PrismaClient`, changes the schema into a contract, moves connection/configuration into `prisma.config.ts`, and replaces `generate` with `emit`. The PostgreSQL migration guide also describes a rewrite of application query usage and a new set of `@prisma/orm-*` packages.

**Selected migration direction for Ellaria: Prisma 7 as the first Cloudflare-compatible target, not Prisma 8.** This is a staged compatibility decision, not a claim that Prisma 7 is the newest release. Prisma 7 still has a documented Cloudflare Workers path using the Worker-targeted `prisma-client` generator, `runtime = "cloudflare"`/ `workerd`, and a matching PostgreSQL adapter. That path is much closer to the existing generated-client query API than Prisma 8's contract/query rewrite.

Because Ellaria is currently on Prisma 5.14.0, do not jump directly to Prisma 7. Use the supported upgrade guidance one major version at a time: 5 -> 6 -> 7. Prisma 6 is now unsupported (no fixes since 2026-11-19), so treat it only as a short-lived migration bridge: do not deploy or leave production running on Prisma 6 as the target. Complete the Prisma 5 -> 6 compatibility step and proceed to Prisma 7 in the same controlled migration series, with a review checkpoint between them. Keep `prisma` and `@prisma/client` aligned at every step. Pin exact versions only after checking package peer dependencies and the Hyperdrive/pg minimum; do not install an unpinned latest adapter merely because it appears in npm search results.

### Verified compatibility constraints for the Prisma 7 step

- Vercel's configured Node.js runtime is 22.x, which meets Prisma 7's Node 20.19+ minimum and recommended Node 22 line.
- The repository currently pins TypeScript 5.4.5, which meets Prisma 7's minimum 5.4.0, but is below Prisma's recommended 5.9.x. Do not silently upgrade TypeScript together with the ORM; review its separate Next.js/React type impact.
- Prisma 7's `prisma-client` generator supports both ESM and CommonJS through its `moduleFormat` field. The current application uses CommonJS conventions (`next.config.js` with `require/module.exports`) and has no `"type": "module"`. Prefer evaluating `moduleFormat = "cjs"` for the generated client rather than converting the entire repository to ESM. This avoids an unnecessary global module-format migration, but still requires review of generated import extensions and every build/runtime consumer.
- Prisma 7 requires the `prisma-client` generator with an explicit output path for the Worker target, plus updating every `@prisma/client` import to the generated entry point. The Cloudflare guide specifies `runtime = "cloudflare"` (or `workerd`) and a PostgreSQL driver adapter.
- Prisma 7 requires a driver adapter for PostgreSQL. The current Prisma 5 singleton has no adapter. The adapter's underlying `pg` pool defaults differ from Prisma 6 and the existing Vercel connection limit. Explicitly configure pool size, connection timeout, idle timeout, and error handling to preserve the existing Vercel connection budget; separately configure Hyperdrive-backed Worker usage.
- Prisma 7 moves CLI connection configuration from schema datasource URL/directUrl fields to root `prisma.config.ts`; environment loading is no longer implicit. Preserve the distinction between pooled runtime `DATABASE_URL` and unpooled migration `DATABASE_URL_UNPOOLED`/legacy `DIRECT_URL`. The existing production-only migration guard must remain unchanged in behavior.
- Prisma 7 changes SSL certificate validation defaults and removes Prisma Client middleware. Search for middleware and SSL assumptions before the major upgrade; do not apply insecure certificate bypasses as a shortcut.

Prisma 7 remains maintained with bug and security fixes until 2028-06-22. Prisma 6 is unsupported as of 2026-11-19. This supports Prisma 7 as the practical target rather than stopping at the transitional 6.x release.

Prisma 8 remains a possible later modernization project, but it is explicitly out of scope for the initial Cloudflare compatibility work. Reconsider it only after the Prisma 7 path is stable, or if a separate cost/benefit review shows the full query and schema migration is justified.

Do not combine generator syntax from different major versions. Keep the Vercel migration tooling and Cloudflare runtime generation strategy coordinated and version-aligned.

### Generated clients for two runtimes

The same Ellaria source tree must continue to run on Vercel Node.js while also supporting Cloudflare Workerd. The Prisma 7 generator exposes a runtime target (`nodejs` or `workerd`/`cloudflare`) and allows multiple generator blocks in one schema. Before implementing the provider, verify whether two generated clients should be emitted from the same schema into separate output folders:
- Node.js generated client for the Vercel path (`runtime = "nodejs"`);
- Workerd generated client for Cloudflare (`runtime = "cloudflare"`).

Do not assume a Workerd-targeted generated client is interchangeable with a Node.js-targeted client. Keep generated outputs separate until the exact bundling/runtime behavior is proven. Both runtime clients will use the PostgreSQL adapter in Prisma 7; configure Vercel's adapter pool explicitly to preserve its current one-connection budget. Use `moduleFormat = "cjs"` if required to preserve the repository's current CommonJS setup, and explicitly set compatible generated/import file extensions after checking the selected Prisma 7 release.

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
