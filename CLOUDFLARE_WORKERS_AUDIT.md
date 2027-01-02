# Cloudflare Workers Compatibility Audit

Date: 2027-01-02  
Branch: `feature/cloudflare-workers-compat`  
Audited source head: `de096fa14648e550eea022a1eae30760d18e35c9`

## Scope and safety

This is a static source/configuration audit only. No build, test, typecheck, preview, deployment, migration, database write, production setting, or secret change was performed.

Vercel remains the production host. The Cloudflare Worker remains a testing target and must not receive production traffic until the compatibility checks below pass.

## Confirmed current configuration

- Next.js: 15.5.31
- Prisma CLI and `@prisma/client`: 5.14.0
- NextAuth: 4.24.7
- OpenNext Cloudflare adapter: 1.21.2
- Wrangler: 4.177.0
- PostgreSQL: Neon, with an existing Hyperdrive binding configured in `wrangler.jsonc`
- Prisma generator: `prisma-client-js`, with no driver adapter preview feature enabled
- Runtime database access: module-global `PrismaClient` singleton in `lib/db/prisma.ts`, using `process.env.DATABASE_URL`

## Prisma runtime architecture remains the main application blocker

The current Prisma singleton cannot safely be switched to Hyperdrive by changing only `lib/db/prisma.ts`.

OpenNext's database guidance recommends a request-scoped Prisma client for Cloudflare. With the current `prisma-client-js` generator and Prisma versions before 6.16, the documented path uses `previewFeatures = ["driverAdapters"]` and `PrismaPg` from `@prisma/adapter-pg`. Prisma's package documentation states PostgreSQL driver-adapter support is available from Prisma 5.4.2, so Prisma 5.14.0 is within the supported version range in principle. The project has not installed or configured this adapter yet. The adapter and Prisma packages should be kept on matching versions, and the `pg` dependency must meet Hyperdrive's minimum supported version.

The current application has a shared global `prisma` import pattern. Static inspection of core `lib/` modules confirms that this singleton is used across authentication, audit logging, wallet transactions, comment access, leaderboards, reading maintenance, messaging/streaks, missions, notifications, payment handling, brute-force protection, settings, active-user checks, and VIP services. Some of these paths use interactive transactions. NextAuth's Prisma adapter is also constructed once from the same global client.

Therefore, adding a driver adapter to the existing singleton without refactoring and auditing all call sites would risk breaking request isolation, authentication, transactions, and static rendering. This audit intentionally does not make that unsafe partial change.

### Updated OpenNext + Hyperdrive bundling finding

The previously documented OpenNext issue #1322 is no longer open. The OpenNext maintainer confirmed that it was fixed by #1429, released in OpenNext Cloudflare adapter 1.20.15, with a follow-up fix in #1484. The root cause was that the Workerd-specific build of the transitive `pg-cloudflare` dependency was not being resolved/bundled correctly.

The branch currently uses adapter 1.21.2, which is newer than the stated fix release. This removes issue #1322 as a known unresolved upstream blocker, but does **not** prove that Ellaria's exact dependency graph and Hyperdrive binding work. A Cloudflare preview/runtime database query is still required after the source changes are complete.

## Expanded source inventory (static inspection)

The branch tree contains 170 files under `app/api/`. All 170 route/router source files were inspected for imports of the Prisma singleton, NextAuth configuration/session helpers, Prisma runtime types, and shared database-backed services. The inspection found direct singleton imports across a broad spread of route groups, including admin, creator, coins, comments, community, messaging, posts, profiles, reading, sharing, stories, translator, VIP, storage, and user settings. A number of these routes also call `getServerSession(authOptions)`, so the migration cannot be limited to data-access modules.

The `lib/` source inventory also confirms shared singleton imports in the service layer. Transaction-using services include wallet, leaderboard, messaging streak, missions, payments, brute-force protection, and VIP logic. These need to preserve transaction-client semantics and isolation during any request-scoped refactor.

The auth configuration is especially sensitive: `lib/auth/auth.ts` constructs `PrismaAdapter(prisma)` at module initialization and the CredentialsProvider callbacks query and update users through that same module-global client. The NextAuth route creates one handler from the shared `authOptions`. The application uses JWT sessions, but credentials authorization and JWT refresh still require database access. A Cloudflare-safe database provider must account for these callbacks and the adapter lifecycle rather than assuming middleware is the only auth database touchpoint.

The current migration guard in `scripts/deploy-migrations.cjs` explicitly exits without running migrations whenever `VERCEL` is not set. This means the existing Cloudflare build path will skip migrations, as intended. No migration files or schema definitions were changed.

## Additional runtime compatibility areas still requiring review

The repository tree contains 446 files. In addition to Prisma, the application uses runtime integrations that need explicit Worker validation, including:

- Node.js crypto imports in payment-related services (including `node:crypto` use in manual payment and payment services)
- Redis via `ioredis` (the Node TCP client is dynamically imported and initialized lazily on first cache use; Worker transport compatibility remains unverified)
- Ably server-side realtime integration
- AWS S3 SDK and custom storage providers (including R2/B2/Cloudinary); storage provider selection is also cached in a module-global singleton
- Image processing and `sharp` (native image processing needs a Worker-compatible replacement or a confirmed compatible remote processing path)
- NextAuth 4 middleware and route handlers
- Environment-variable access across payment and storage services

A successful OpenNext build alone will not prove that these integrations work at runtime.

## Workers Builds configuration

The connected Cloudflare Workers Builds project currently targets `main` and its existing commands are not the OpenNext adapter commands. The documented OpenNext Workers Builds flow uses the adapter build and deploy commands. This setting was not changed because it is attached to the active Worker and changing it could affect the current deployment path. Do not change its branch or commands until the feature branch has passed isolated build and preview checks and an explicit deployment decision is made.

## Required next steps before any deployment

1. Inventory every import and call site of the global Prisma singleton, including API routes, server components, server actions, cron routes, and NextAuth callbacks.
2. Design a single database access abstraction that supports both Vercel's existing Neon URL and Cloudflare's Hyperdrive request context without changing the production database or migration behavior.
3. Add and validate the Prisma 5.14-compatible PostgreSQL driver adapter only after confirming the exact `pg` version and adapter package pairing; preserve the existing Vercel native Prisma path.
4. Refactor route/service/NextAuth database access to request-scoped clients, preserving interactive transactions and ensuring no Cloudflare client is reused across requests.
5. Verify the OpenNext #1429/#1484 bundling fix in Ellaria's isolated preview with a real read-only Hyperdrive query.
6. Audit Redis, Ably, storage, crypto, and image processing under the Workers runtime.
7. Only after all source changes are committed, run the agreed build and preview checks. Do not deploy until the preview passes application-level checks.

## Official references

- OpenNext database guide: https://opennext.js.org/cloudflare/howtos/db
- Cloudflare OpenNext adapter guide: https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/
- Cloudflare Hyperdrive PostgreSQL driver requirements: https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/
- Prisma PostgreSQL driver adapter support: https://www.npmjs.com/package/@prisma/adapter-pg
- OpenNext issue #1322 and maintainer's fix note: https://github.com/opennextjs/opennextjs-cloudflare/issues/1322
- OpenNext fix #1429: https://github.com/opennextjs/opennextjs-cloudflare/issues/1429
- OpenNext follow-up #1484: https://github.com/opennextjs/opennextjs-cloudflare/issues/1484


## Focused transaction and runtime call-site review

A second focused review of the core database-backed services found several migration hazards that must be handled explicitly:

- The wallet service exposes `addCoinsInTransaction(tx, ...)` and is called from mission completion. This is a useful existing pattern: transaction-owned helpers must continue accepting the caller's transaction client instead of silently opening another client.
- Mission completion performs a multi-record atomic operation: it marks a mission complete, awards Coins/EXP, and grants inventory/cosmetic entitlements in one interactive transaction. A refactor must preserve that single atomic boundary.
- The leaderboard reset runs a long interactive transaction and invokes `shouldSendNotification` from inside it. The current helper accepts a transaction client, and the leaderboard caller passes `tx`, so the preference read now stays on the same transaction client. Preserve this explicit dependency when migrating the provider.
- The messaging streak service uses an interactive transaction with retry handling for Prisma serialization conflicts. The adapter migration must preserve the transaction isolation/retry behavior and must not wrap the transaction callback in a way that loses the transaction-scoped client.
- Brute-force protection uses PostgreSQL transaction-scoped advisory locks via `pg_advisory_xact_lock(hashtext(...))`. This is PostgreSQL-specific behavior that must be tested through Hyperdrive; replacing it with a non-atomic in-memory limiter would weaken login protection.
- Payment service code imports `randomUUID` from `node:crypto` and performs database writes around external provider calls. Worker compatibility must be assessed separately from database changes, and payment operations must not be moved into long-lived database transactions around network requests.
- Redis, Ably, and storage provider modules cache clients/providers in module-level variables. These are not automatically equivalent to a Prisma client: their Worker support and lifecycle need independent validation. The current Redis implementation dynamically imports `ioredis` and attempts connection only on first cache use; Worker TCP compatibility remains unverified.

### Safe refactor constraints

The following constraints are now explicit for the implementation plan:

1. Keep the existing Vercel Prisma engine path operational and retain its current `DATABASE_URL` behavior.
2. Cloudflare must obtain its Hyperdrive connection string from the request's Cloudflare context, not from a build-time environment snapshot.
3. A Cloudflare Prisma client must not be cached globally across requests. Any request-local reuse must be bounded to the current request and use the documented Worker-compatible adapter.
4. Existing transaction helpers must receive and reuse the caller's transaction client. Do not replace them with independent calls to a global provider.
5. NextAuth v4 currently constructs its Prisma adapter at module initialization and its JWT callback performs a database query. A generic request-scoped Prisma getter alone will not fix this; auth configuration/handler construction needs its own supported request-context design.
6. Static generation, metadata, sitemap, and ISR code cannot assume a request context exists. These call sites need a deliberate async Cloudflare-context path or must remain on a runtime that supports their current access pattern.
7. No schema or migration change is justified by the current evidence. Do not change `prisma/migrations`, reset the database, or apply a live migration as part of this compatibility work.

This review remains source-only. It does not establish runtime compatibility, and no build, test, preview, or deployment has been run.

### Confirmed nested-client transaction escape

The notification helper's current implementation has been corrected: `shouldSendNotification()` accepts either the normal Prisma client or a Prisma transaction client, and both the leaderboard reset and internal payment settlement pass their active `tx` client. This removes the previously identified nested-global-client escape for those two transactional call sites. Preserve this explicit transaction-client propagation during the provider migration; audit any additional call sites before changing the default.

## NextAuth v4 request-context assessment

The current auth configuration is a module-level `authOptions` object. It constructs `PrismaAdapter(prisma)` at import time, configures JWT sessions, and uses only the Credentials provider in the current provider list. The credentials `authorize()` callback performs account lookup, brute-force reservation, password verification, and `lastActiveAt` update through the imported global Prisma client. The JWT callback then performs another database lookup to refresh account roles/profile/Coins/EXP and validate `sessionVersion`.

Implications:

- The current Credentials login path does not become Worker-compatible merely by changing the adapter construction; its `authorize()` callback and brute-force service still require a request-aware database provider.
- JWT session reads also access the database through the module-global singleton, so protected page/API requests can fail even after a successful sign-in unless the callback's DB access is addressed.
- `PrismaAdapter(prisma)` is instantiated once at module import. Although the current provider list contains Credentials only, adapter behavior should not be assumed irrelevant: future OAuth/account-linking use would require adapter calls to resolve the same request-scoped client.
- `middleware.ts` uses `next-auth/middleware` and reads JWT token claims without an explicit database query. Its compatibility should be checked independently against the Cloudflare runtime; it is not a substitute for fixing the database access in the JWT callback.
- The auth route currently constructs one module-level `NextAuth(authOptions)` handler and exports it for GET/POST. Any Cloudflare-specific handler change must be tested with both methods and must preserve the Vercel path.

### Architecture decision: no partial Prisma singleton replacement

Do not replace `lib/db/prisma.ts` with a request-scoped getter yet. The codebase has many direct imports of the exported `prisma` object, and core services depend on both delegate calls and interactive transactions. A partial replacement would create a mixed model where some calls use request-bound clients and others still use a global client; it could also break transaction callback clients and NextAuth callback execution.

Before changing the singleton, the implementation needs a compile-time-compatible provider contract and a complete call-site migration strategy. The provider must distinguish Vercel from Cloudflare, resolve Cloudflare context at invocation time, and make transaction clients flow explicitly through nested services. The auth path must be handled as part of that same migration rather than as a standalone patch.

This assessment is source-level only. No runtime compatibility is claimed and no build/test/preview/deployment has been run.


## Prisma schema and dependency verification (2027-01-02)

The current branch's actual files were re-read at HEAD before recording this section:

- `prisma/schema.prisma` uses `provider = "prisma-client-js"` and has no `previewFeatures = ["driverAdapters"]` declaration.
- `package.json` pins both `prisma` and `@prisma/client` to `5.14.0`.
- `package.json` does not currently declare `@prisma/adapter-pg`, `pg`, or `@types/pg`.
- The current schema includes the standard NextAuth `Account` and `Session` models, but the application is configured for JWT sessions. This does not remove the DB dependencies in Credentials authorization or the JWT callback described above.
- The existing `lib/db/prisma.ts` singleton applies `connection_limit=1` and `pool_timeout=20` to the Vercel runtime URL. Any dual-runtime provider must preserve that Vercel behavior rather than silently replacing it with pg pool defaults.
- The current package scripts still use `node scripts/deploy-migrations.cjs && prisma generate && next build` for the normal build, while `cf:build` invokes OpenNext directly. The migration guard must remain unchanged unless a separately reviewed migration workflow is designed.

### Adapter version gate

Prisma's published adapter documentation says PostgreSQL driver-adapter support begins at Prisma 5.4.2, so Prisma 5.14.0 is within the broad supported Prisma range. However, that statement alone does not prove that a specific `@prisma/adapter-pg` release has matching 5.14.0 peer/dependency metadata or that its bundled `pg` version meets Hyperdrive's runtime requirements.

The exact `@prisma/adapter-pg@5.14.0` package pairing and its transitive dependency graph have **not** been verified from the repository or a lockfile. The repository has no lockfile in its current tree, and `pg` is not a direct dependency. Therefore:

1. Do not install the latest adapter package against Prisma 5.14.0.
2. Before any dependency edit, verify that the exact adapter release exists and inspect its published peer dependencies and transitive `pg` range.
3. Pin matching Prisma CLI, client, and adapter versions; explicitly include a Hyperdrive-compatible `pg` version if required by that adapter's packaging.
4. Generate and validate only after the full source migration is complete and the user authorizes the agreed verification stage.

This is a dependency-selection gate, not a reason to upgrade Prisma across the application as part of a Cloudflare-only change. A Prisma major/minor upgrade would affect the Vercel production path and needs its own compatibility review.

### Updated implementation boundary

No Prisma schema, package dependency, lockfile, database provider, auth handler, migration, or runtime code was changed during this review. The safe next implementation unit is still a complete database-provider migration plan and a full call-site map, not a one-file adapter patch.


## Runtime integration source review (2027-01-02)

The following implementation details were confirmed by re-reading the current branch files. These are source findings, not runtime test results.

### Redis

`lib/cache/redis.ts` imports only the `ioredis` type at module scope. It dynamically imports the runtime package and attempts a connection on first cache use. Cache methods swallow Redis errors and fall back to uncached behavior. This avoids module-evaluation socket initialization but does not establish that ioredis TCP works in Workers.

Implementation requirement: do not assume that `ioredis` is supported in Workers merely because Node.js compatibility is enabled. Verify the chosen Redis service's supported protocol/client and connection lifecycle. If the Worker runtime cannot support the current client, isolate the cache behind a Worker-compatible HTTP/REST implementation while preserving the existing no-cache fallback and Vercel behavior.

### Image processing

`lib/image/optimizer.ts` statically imports `sharp` and uses it for resize, format conversion, metadata, and image validation. This is a native Node image-processing dependency and is a high-confidence Worker incompatibility risk. It is imported at module load, so even code paths that do not call optimization may be affected if the module is included in a Worker bundle.

Implementation requirement: identify every call site and route before choosing a replacement. Keep the existing Sharp implementation available to Vercel if needed; use a Worker-compatible image service/API or a compatible WebAssembly implementation for Cloudflare. Preserve format, resize, quality, and metadata behavior rather than silently bypassing image processing.

### Ably realtime

`lib/realtime/ably.ts` imports `@ably/pubsub-server`, lazily creates one module-level client from `ABLY_API_KEY`, and publishes through a private conversation channel. The key is read when the client is first requested, not during module import. This avoids eager network connection at import time, but does not establish that the package's transport, crypto dependencies, or cached client lifecycle are compatible with Workers.

Implementation requirement: validate package support and a real isolated publish/subscribe flow. Do not expose the server API key to browser code. Preserve the existing private channel naming and server-side authorization model.

### Storage provider

`lib/storage/provider.ts` lazily caches one provider selected from `process.env.STORAGE_PROVIDER`. It deliberately rejects local filesystem storage in production/serverless environments and supports R2 or B2. This is safer than silently writing uploads to an ephemeral Worker filesystem, but the provider's process-environment configuration and SDK clients still need Worker-specific validation.

Implementation requirement: resolve Cloudflare bindings/configuration from the runtime context where required, rather than assuming every binding is represented by a build-time process environment variable. Validate R2 and B2 independently; do not change the active storage backend or migrate existing objects during compatibility work.

### Middleware and authentication route

The current `middleware.ts` wraps NextAuth v4's `withAuth`, reads JWT claims, and applies the maintenance gate. It does not directly query Prisma in the middleware body. The NextAuth route still creates one module-level `NextAuth(authOptions)` handler for GET and POST, while the imported auth options retain the global Prisma dependencies described above.

Implementation requirement: check the exact OpenNext/Workers middleware support for this Next.js version and adapter configuration. Even if middleware itself runs successfully, this does not solve the database calls made by Credentials authorization and the JWT callback.

### Migration guard

The current `scripts/deploy-migrations.cjs` explicitly exits successfully outside Vercel. On Vercel, it skips Preview, refuses unknown environments, and only runs `prisma migrate deploy` in Production after requiring `DATABASE_URL_UNPOOLED` or the legacy `DIRECT_URL`. This behavior is a production safety boundary and must not be broadened to Cloudflare builds as a shortcut.

### Runtime risk disposition

| Area | Confirmed source behavior | Current disposition |
|---|---|---|
| Redis | ioredis is dynamically imported and connected lazily on first cache operation; failures become cache misses/no-ops | Still not a supported Worker transport; use a separate Worker-compatible HTTP implementation or uncached fallback |
| Sharp | Native image package statically imported by optimizer | High-confidence incompatibility risk; requires alternate Cloudflare path |
| Ably | Server client lazily cached in module scope | Package/runtime transport unverified |
| R2/B2 | Provider lazily selected and cached; local storage rejected in production | Validate bindings, SDK, and upload/download flows independently |
| NextAuth middleware | JWT-based withAuth wrapper and maintenance gate | Middleware support must be verified separately |
| NextAuth route | Module-level GET/POST handler uses shared auth options | Must be redesigned/tested with request-aware DB access |
| Migrations | Runs only on Vercel Production; skips other environments | Preserve unchanged |

No code, dependency, environment variable, binding, database, migration, storage object, or deployment setting was changed as part of this review.


## Direct Prisma call-site inventory across server-rendered app and shared code (2027-01-02)

A further pass was completed against the current branch tree at commit `eb3bf7df253b015bf3c135f72a9a973c2b6127ef`. It covered all 40 TypeScript/JavaScript files under `lib/`, all 107 non-API TypeScript/JavaScript files under `app/`, and all 56 files under `components/`, `hooks/`, and `src/`. The component/hook/source scan found no direct Prisma singleton imports or direct Prisma delegate calls in those 56 files. The API route inventory remains the previously completed 170-file inspection.

### Shared library modules with direct Prisma usage

The following 16 library modules directly import or use the current Prisma singleton:

- `lib/audit/audit.service.ts`
- `lib/auth/auth.ts`
- `lib/coins/wallet.service.ts`
- `lib/comments/access.ts`
- `lib/leaderboard/leaderboard.service.ts`
- `lib/maintenance/reading.ts`
- `lib/messages/streak.ts`
- `lib/missions/mission.service.ts`
- `lib/notifications/shouldSendNotification.ts`
- `lib/payments/ManualQRIS.ts`
- `lib/payments/payment.service.ts`
- `lib/posts/ensure-active-user.ts`
- `lib/security/bruteforce.ts`
- `lib/settings/telegram.ts`
- `lib/users/is-active-user.ts`
- `lib/vip/vip.service.ts`

This confirms that the migration boundary is not limited to route handlers. The library layer contains both ordinary delegate access and transaction-owning services; the latter must accept a request client or transaction client explicitly.

### Server-rendered app modules with direct Prisma usage

The scan found direct Prisma imports/usages in these 15 app modules:

- `app/admin/dashboard/page.tsx`
- `app/founder/layout.tsx`
- `app/moderator/page.tsx`
- `app/new-series/page.tsx`
- `app/new-update/page.tsx`
- `app/page.tsx`
- `app/profile/[username]/connections/page.tsx`
- `app/profile/[username]/page.tsx`
- `app/profile/page.tsx`
- `app/profile/views/page.tsx`
- `app/reader/[slug]/[chapterId]/page.tsx`
- `app/series/[slug]/page.tsx`
- `app/sitemap.ts`
- `app/trending/page.tsx`
- `app/vip/page.tsx`

Most UI components do not import Prisma directly; they receive rendered data or call API routes. This is a useful separation to preserve: data access should remain in server route/page/service boundaries rather than leaking into client components.

### Rendering-context distinctions

The direct Prisma call sites have different execution contexts and cannot all use one synchronous request getter:

- `app/page.tsx`, `app/reader/[slug]/[chapterId]/page.tsx`, `app/new-series/page.tsx`, `app/new-update/page.tsx`, `app/trending/page.tsx`, and `app/vip/page.tsx` explicitly export `dynamic = 'force-dynamic'`. Their database access is request-time and can be considered for a request-context provider.
- Profile, founder, moderator, admin dashboard, series, and connection pages are server-rendered modules with authentication or route-dependent data. Their actual Next.js rendering mode and context behavior must be verified in the final migration, rather than inferred from the presence of Prisma.
- `app/sitemap.ts` queries the database from a metadata route and does not explicitly declare `dynamic = 'force-dynamic'`. It needs a deliberate strategy: build-time database access on the existing Vercel path, an explicitly dynamic Worker metadata route if supported, or a separately generated sitemap. It must not blindly call a request-only Cloudflare context from a build-time/static invocation.

### Migration inventory summary

| Source area | Files inspected in this pass or prior audit | Direct Prisma finding |
|---|---:|---|
| API routes/routers | 170 | Existing inventory confirms broad direct/shared DB usage across route groups |
| Non-API app modules | 107 | 15 modules directly import/use Prisma |
| Shared `lib/` modules | 40 | 16 modules directly import/use Prisma |
| Components/hooks/src | 56 | No direct Prisma imports/delegate calls found |
| **Total scoped source files** | **373** | **Not a complete count of every indirect DB call** |

This inventory is a source map, not a claim that only 31 files need changes. API routes and modules that call database-backed services also require migration even when they do not import Prisma themselves. Type-only Prisma imports, generated client types, and indirect service calls must be tracked separately during implementation.

## Required migration sequencing

The implementation should be split into complete, reviewable units in this order:

1. **Provider contract and runtime detection:** define how Vercel obtains its current native Prisma client and how Cloudflare obtains a per-request Hyperdrive-backed client. Do not expose a Cloudflare client as a module-global singleton.
2. **Transaction contract:** type and propagate the active transaction client through wallet, missions, leaderboard, messaging streak, payment, VIP, and brute-force flows. Fix the nested notification-preference lookup so it uses the caller's transaction client where required.
3. **Authentication:** refactor Credentials authorization, brute-force checks, JWT refresh, NextAuth adapter construction, and the GET/POST route lifecycle together. Validate login, logout, session refresh, banned-user handling, and sessionVersion invalidation.
4. **API and service call sites:** migrate all direct route imports and indirect service consumers. Preserve route authorization, response formats, and existing transaction boundaries.
5. **Server-rendered pages and metadata:** migrate the 15 direct page/layout/metadata call sites with explicit treatment for request-time versus build-time rendering.
6. **External runtime integrations:** resolve Redis, Sharp, Ably, storage, and crypto compatibility without changing the Vercel production behavior or moving existing storage data.
7. **Isolated verification:** only after all source changes are committed, run the agreed build and tests, then a non-production Cloudflare preview with read-only database checks and representative auth/storage/realtime/image tests.

No application source or dependency was changed in this inventory pass. The provider contract remains intentionally unimplemented until the complete migration can be made without leaving mixed global and request-scoped database access.

### Prisma version gate clarified by current official runtime guidance

The compatibility question is broader than whether Prisma 5.14 accepts a PostgreSQL driver adapter:

- Prisma's current Edge deployment guidance says the Rust-free `engineType = "client"` architecture became generally available in Prisma 6.16.0 and requires a driver adapter.
- The Prisma ORM 7 Cloudflare deployment guide documents the `prisma-client` generator with `runtime = "cloudflare"` (or `workerd`) and a PostgreSQL driver adapter. Prisma 7 is still maintained; Prisma 8 is current, but it is a materially larger contract/query API migration.
- OpenNext's database guidance requires request/invocation-scoped Worker clients and warns against a module-global client/pool reused across requests. For Hyperdrive specifically, Cloudflare documents that Worker-side clients are cleaned up at invocation end while Hyperdrive retains the pooled origin connections; do not add an unconditional `client.end()` cleanup without confirming adapter semantics.
- OpenNext `getCloudflareContext()` must be called within request/runtime context, not during module evaluation. Static-generation routes require async context mode, and routes that need incoming-request bindings must be dynamic.
- Cloudflare Hyperdrive requires node-postgres `pg@8.16.3` or newer. The project's current manifest does not declare `pg` or `@prisma/adapter-pg`.

This means the earlier statement that Prisma 5.14.0 falls within the broad driver-adapter support range (5.4.2+) is **not sufficient evidence** that the existing generated Prisma 5.14 client can run in Workerd. Do not add only `driverAdapters` and `@prisma/adapter-pg` as a presumed fix.

**Implementation decision:** treat the Prisma 5.14-to-Cloudflare path as unverified and blocked pending a version-specific proof. The likely supported route requires a coordinated Prisma upgrade to at least the release line that supports the Rust-free client runtime, plus a matching adapter/driver and generated-client configuration. Because Prisma CLI/client are also used by Vercel production and migrations, any upgrade must be planned as a shared application dependency change, not a Cloudflare-only patch. Keep Vercel production untouched until that migration is complete and independently verified.

Official evidence:
- Prisma v6 edge deployment: https://www.prisma.io/docs/orm/v6/prisma-client/deployment/edge
- Prisma v6 Cloudflare deployment: https://www.prisma.io/docs/orm/v6/prisma-client/deployment/edge/deploy-to-cloudflare
- Current Prisma Cloudflare Worker guide: https://www.prisma.io/docs/guides/deployment/cloudflare-workers
- OpenNext Cloudflare database guide: https://opennext.js.org/cloudflare/howtos/db
- Cloudflare Hyperdrive pg minimum: https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/


## Prisma 7 / Hyperdrive implementation constraints (updated 2027-01-02)

The version-specific review now selects Prisma 7 as the initial Worker-compatible target. Prisma 6 is no longer supported as of 2026-11-19, so it is only a short-lived compatibility bridge while moving from 5.14 to 7; it is not a production target. Prisma 7 remains maintained until 2028-06-22.

The repository baseline is compatible with Prisma 7's minimum toolchain versions: Vercel is configured for Node 22.x and TypeScript is 5.4.5 (Prisma 7 minimum 5.4.0). However, Prisma 7 is ESM-first, changes the generator to `prisma-client` with explicit output, requires driver adapters, moves datasource CLI configuration into `prisma.config.ts`, and changes environment loading. Current CommonJS config/scripts and all `@prisma/client` imports must be treated as migration work; do not change package module mode or dependencies until the selected Prisma 7 generator/module format is proven against Next.js, Vercel, Wrangler, OpenNext, scripts, seed, and NextAuth.

For PostgreSQL, Prisma 7's `@prisma/adapter-pg` defaults to a pool maximum of 10 and no connection-acquire timeout, unlike the existing Vercel Prisma setup that explicitly sets `connection_limit=1` and `pool_timeout=20`. Set explicit adapter pool limits/timeouts for Vercel and Cloudflare; do not assume the URL parameters continue to control the driver adapter. Hyperdrive pools origin connections across Worker invocations, so create the Worker-side adapter/client in the active invocation and let Hyperdrive own origin pooling. No database connection string or secret belongs in this repository.

The branch also has a source-only build-isolation correction in `next.config.js`: `initOpenNextCloudflareForDev()` now runs only when `NODE_ENV === 'development'`. This is intended to stop Wrangler's local Hyperdrive proxy from being initialized during Vercel Preview builds. It has not been build-verified; keep the verification gate closed until all implementation commits are complete and the user authorizes it.

Official references:
- Prisma ORM 7 upgrade guide: https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7
- Prisma ORM release support: https://www.prisma.io/docs/orm/release-status
- Prisma ORM 7 Cloudflare Workers guide: https://www.prisma.io/docs/orm/v7/prisma-client/deployment/edge/deploy-to-cloudflare
- Prisma ORM 7 connection pool: https://www.prisma.io/docs/orm/v7/prisma-client/setup-and-configuration/databases-connections/connection-pool
- OpenNext bindings/request context: https://opennext.js.org/cloudflare/bindings
- Cloudflare Hyperdrive lifecycle: https://developers.cloudflare.com/hyperdrive/concepts/connection-lifecycle/


## External runtime integrations: concrete source findings (2027-01-02)

The following source-level review was completed after the Prisma/provider audit. It is not a runtime compatibility claim; no build or Worker test was run.

### Redis — `lib/cache/redis.ts`

- Imports only the `ioredis` type at module scope. The runtime package is dynamically imported and connected lazily on first cache operation; this avoids opening a socket during module evaluation but does not make the TCP client Worker-compatible.
- Cache errors are intentionally fail-open: reads return `null`, writes/deletes are ignored, and `getOrSet` falls back to the source function. Preserve this behavior.
- Worker compatibility of the current ioredis TCP transport remains unverified. The lazy import prevents module-evaluation socket creation, but a cache operation in a Worker may still fail and fall back to an uncached source read/write no-op. If the configured Redis provider exposes a supported HTTP interface, evaluate a separate Worker HTTP implementation; otherwise retain the uncached fallback. Do not invent a Redis REST endpoint or move cache data.

### Image processing — `lib/image/optimizer.ts`

- Statically imports native `sharp`; exposes resize (inside/no enlargement), WebP/JPEG/PNG quality conversion, metadata, and image validation.
- Native Sharp is not a safe Cloudflare Workers runtime dependency. Keep the existing Sharp implementation for Vercel. A Worker path must preserve the public method contract and output behavior, including MIME/format, resize bounds, quality, metadata, and validation. The existing Wrangler Images binding is declared, but its API does not automatically provide an equivalent drop-in `Buffer` optimizer/metadata contract. Do not replace this with a no-op or silently skip optimization.

### Ably — `lib/realtime/ably.ts`

- Uses `@ably/pubsub-server` `createHttpClient`, not a raw TCP client; the API key is read server-side and the client is cached at module scope.
- HTTP transport is a promising Worker path, but package runtime compatibility, Web Crypto requirements, module initialization, and request publishing behavior still require isolated verification. Preserve private conversation channel naming and never expose `ABLY_API_KEY` to client code. Do not remove real-time events as a compile workaround.

### Storage — `lib/storage/provider.ts`, `R2Storage.ts`, `B2Storage.ts`

- Provider selection is cached module-wide and driven by `STORAGE_PROVIDER`; production/serverless refuses local storage, which must remain.
- Both deployed providers currently use AWS SDK v3 `S3Client` and S3 presigning, not a native Cloudflare R2 bucket binding. Wrangler currently declares Images and Hyperdrive bindings but no `r2_buckets` binding. The current S3 HTTP handler/runtime compatibility and streaming Body handling must be verified in Workers.
- R2 protected paths for `proofs/` and `chapters/` route through the application's protected storage endpoint; preserve that authorization behavior. B2 uses the same protected route contract. Keep existing keys, URLs, buckets, and objects unchanged. Do not migrate storage or add new bindings without explicit approval.

### Middleware and NextAuth — `middleware.ts`, `lib/auth/auth.ts`

- Middleware uses NextAuth v4 `withAuth` and JWT claims only; the maintenance gate does not directly query Prisma. OpenNext/Next.js middleware execution and JWT secret propagation still need Worker verification.
- `lib/auth/auth.ts` constructs `PrismaAdapter(prisma)` at module initialization and Credentials/JWT callbacks query the global Prisma singleton. This cannot be fixed by changing only the database provider export. Adapter lifecycle, Credentials authorize, brute-force transaction scope, JWT refresh/sessionVersion invalidation, and GET/POST handler must be migrated together.
- The session callback imports the generated `Role` type from `@prisma/client`; Prisma 7's custom generated output requires updating this and all other type/value imports, not only the singleton module.

### Current disposition

| Integration | Current Worker readiness | Safe next step |
|---|---|---|
| Redis | Worker HTTPS REST transport is implemented; Node ioredis remains lazy | Configure `REDIS_REST_URL` and `REDIS_REST_TOKEN`; without them, fail open to cache misses |
| Sharp | Worker chapter watermark path uses the existing `IMAGES` binding; Sharp is dynamically loaded only on Node | Audit remaining image-processing call sites and keep equivalent output/content-type behavior |
| Ably | Conversation event publishing now uses HTTPS REST with server-only Basic auth | Verify delivery, auth, and retry behavior in isolated Worker verification |
| R2/B2 | Native R2 bucket adapter and Web Crypto direct-message presigner are implemented; `ELLARIA_BUCKET` binding is still absent | Approve/configure the existing bucket binding and R2 secrets before enabling Worker storage; B2 remains Node-only |
| NextAuth middleware | JWT-only logic, OpenNext execution unverified | Verify middleware routing and secret/runtime handling |
| NextAuth DB adapter | Global Prisma at module initialization | Migrate as one auth + provider unit |



## Request-local rate limiter: source correction (2027-01-02)

`lib/security/rate-limit.ts` previously created a module-scope `setInterval` to prune its in-memory Map. That timer is not suitable for the Workers lifecycle. The source has been changed to prune expired entries opportunistically during requests and cap the Map at 10,000 keys, avoiding a module-scope timer and unbounded key growth.

This remains an isolate-local best-effort limiter. It is not a distributed security boundary and does not coordinate limits across Worker instances. A shared rate-limit service is still required for security-sensitive limits that must be consistent across instances. No cache provider or external service was added or reconfigured.

## Hyperdrive driver floor verified against current Cloudflare documentation

Cloudflare's current Hyperdrive driver matrix specifies `pg@8.16.3` as the minimum supported node-postgres version and requires `nodejs_compat` plus a compatibility date on or after 2024-09-23. Ellaria's Wrangler configuration already enables `nodejs_compat`, but the package manifest currently does not include `pg` or `@types/pg`.

The Prisma package README's broad statement that the adapter supports Prisma 5.4.2+ does not prove that a specific adapter release exists with matching peer/dependency metadata for this repository's Prisma 5.14.0 pins. The npm version listing currently exposes only a 5.11.0 stable adapter tag in its abbreviated tags view, so exact package metadata must be established before any dependency edit. Do not assume the Prisma 7 adapter release can be paired with Prisma 5.14.0.

References:
- Cloudflare Hyperdrive supported driver matrix: https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/
- Cloudflare node-postgres setup: https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/node-postgres/
- Prisma adapter package listing: https://www.npmjs.com/package/@prisma/adapter-pg?activeTab=versions

## Rate-limit fallback hardening (2027-01-02)

The isolate-local in-memory fallback in `lib/security/rate-limit.ts` now avoids scanning the entire key map on every request. Expired entries are replaced when the same key is seen again; when the 10,000-key capacity is reached, the oldest key is evicted. This bounds memory and makes per-request cleanup work constant-time rather than performing a full-map scan.

Client IP resolution now prefers Cloudflare's `cf-connecting-ip`, then `x-real-ip`, then the first address in `x-forwarded-for`. This improves the Worker-facing header preference while retaining fallback compatibility for the existing Node deployment.

**Security boundary remains unchanged:** the map is isolate-local and is not a distributed rate-limit authority. Limits can diverge across isolates and instances and reset when an isolate is replaced. Authentication, abuse prevention, and other security-critical limits must use a shared atomic provider (for example, a Durable Object) before relying on these limits in Cloudflare production. No Durable Object binding or production routing was added in this pass.


## Storage and Direct Message Worker source migration (2027-01-02)

- Storage provider selection no longer statically imports filesystem or AWS SDK modules. The Node providers are dynamically loaded only in Node runtimes; Cloudflare requests resolve the native R2 provider from `env.ELLARIA_BUCKET`.
- The native R2 provider supports upload, read, protected proof/chapter reads, existence checks, deletion, and paginated listing. Public assets are streamed through the storage route; protected assets retain the existing entitlement, role, owner, wait-unlock, and watermark checks.
- The storage API now uses the Worker Images binding for chapter watermarking. Sharp is loaded dynamically only for Node/Vercel.
- Direct Message media upload, verification, deletion, and signed download now use Web Crypto SigV4 against the R2 S3 endpoint on Workers. The existing AWS SDK implementation is isolated in `DirectMessagesUploadNode.ts` for Node/Vercel.
- The three Direct Message media API routes no longer force Node runtime and pass their request-scoped Prisma client into authorization and persistence.
- **Not operational yet:** `wrangler.jsonc` still has no `ELLARIA_BUCKET` binding. The source code deliberately does not modify Cloudflare production configuration or secrets. The R2 bucket name and access-key secrets must be confirmed and approved before enabling the Worker storage path.
- These changes remain unbuilt and untested by instruction; no R2 object has been moved, deleted, or rewritten.


## Server components and shared runtime dependencies (2027-01-02)

- All 15 DB-backed server-rendered modules identified in the initial audit now use request-scoped database access. The pages are marked dynamic where request-bound Cloudflare bindings are needed.
- Telegram settings no longer import the Node singleton eagerly.
- ImageOptimizer now uses the Cloudflare Images binding on Workers and loads Sharp dynamically only on Node.
- Redis Worker cache uses the HTTPS REST path; the shared rate limiter uses an atomic Redis Lua script when REST credentials are configured, otherwise it remains a bounded isolate-local best-effort fallback.
- The app tree contains no dedicated `use server` action modules with direct Prisma imports; server mutations remain in API route handlers.


## Full API route source inventory (2027-01-02)

A fresh content-level scan of all 169 `app/api/**/route.ts` files is complete:

- **168 route files** use `withRuntimePrisma` for request-scoped Cloudflare/Vercel database selection.
- The remaining `/api/translator/chapters` route is an intentional HTTP 410 response and has no database access.
- No API route file retains a static import from `@/lib/db/prisma` or a direct `prisma.` reference.
- No API route declares `runtime = 'nodejs'`.
- No API route statically imports Sharp, ioredis, Node filesystem/path modules, or AWS S3 SDK modules. Node-only storage and S3 helpers are loaded dynamically behind runtime selection.
- A malformed duplicate closing brace in `app/api/messages/[messageId]/route.ts` was found during this scan and corrected.

This confirms **source-level database-provider coverage for all API route files**, not successful Worker execution. The remaining verification risks are indirect package/runtime compatibility, R2 binding/secrets, Prisma package installation/lockfile, and transaction/runtime behavior. No build, test, lint, typecheck, preview, migration, or deployment was run.


## Authentication and scheduled-route audit (2027-01-02)

- Every API route that calls `getServerSession` now uses `createAuthOptions(db)`; no route retains the legacy module-level `authOptions` call.
- The four cron API routes (backup, leaderboard reset, payment expiry, VIP expiry) use the runtime database provider. They are still HTTP endpoints; Cloudflare Cron Triggers have not been added to `wrangler.jsonc`.
- No API route explicitly selects the Node.js runtime. The sole no-database route remains the intentional translator-chapters 410 response.
- The repository has no package lockfile. Dependency resolution and Prisma 7 installation remain unverified.
- Redis REST atomic rate limiting is implemented, but shared rate-limit guarantees require `REDIS_REST_URL` and `REDIS_REST_TOKEN` to be configured in Cloudflare. Without them, the bounded isolate-local fallback is best-effort only.
