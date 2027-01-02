# Cloudflare Database Migration Contract

Status: Prisma 7 package/config migration and a request-scoped Hyperdrive client helper are committed; multiple public and authenticated API handlers now use the runtime provider, including protected storage authorization checks. Full API, server-rendered, metadata, server-action, background-job, and Worker service compatibility migration remains incomplete.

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

1. Verify the committed Prisma 7 dependency/config migration with the authorized verification stage.
2. Wire the request-scoped Hyperdrive helper through API routes and server-rendered request contexts.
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

## Selected Prisma 7 client-generation path (2027-01-02)

The initial Cloudflare migration will retain Prisma 7's `prisma-client-js` generator. Do **not** use the newer `prisma-client` generator for the current Next.js 15 build.

OpenNext's database guide confirms:
- Prisma 7 still supports `prisma-client-js`.
- The generated client must use the default output; do not configure a custom `output`, because OpenNext needs to patch the generated package for Workerd.
- OpenNext 1.20.15+ selects the Workerd package build for externalized packages.
- The new `prisma-client` generator emits WASM. On Next.js 15, the default webpack build cannot bundle that output; it requires the Turbopack build path.

This choice is a compatibility bridge for Ellaria's existing Next.js 15.5.31 / OpenNext 1.21.2 stack. Revisit it only when the app deliberately upgrades to a compatible Turbopack build pipeline. Do not add two generated clients or rewrite existing `@prisma/client` imports as part of this initial path.

### Prisma package and adapter requirements

- Completed on this branch: `prisma`, `@prisma/client`, and `@prisma/adapter-pg` are pinned to 7.10.1; `pg` is pinned to 8.16.3 (Hyperdrive's documented minimum); `@types/pg` is declared.
- The manifest also adds `dotenv` for Prisma CLI configuration and enables ESM package mode. The Next.js config is now `next.config.mjs`; PostCSS plugins are declared through the supported `postcss` package.json field.
- Prisma 7 PostgreSQL clients require a driver adapter. The Vercel singleton now uses `PrismaPg` with a one-connection pool and a 20-second connection timeout.
- `prisma.config.ts` now owns the migration URL and seed command. It prefers `DATABASE_URL_UNPOOLED`, then `DIRECT_URL`, then `DATABASE_URL`; a local placeholder is used only so client generation can run in secret-free build environments.
- `prisma/schema.prisma` no longer contains datasource URL fields. No database schema model or migration file was changed or executed.
- The existing production-only migration guard remains in place. The dependency upgrade has not been installed or verified by build/test yet; the repository has no lockfile.

### Runtime provider and lifecycle

- Vercel keeps a warm Node.js client with its current connection budget.
- Cloudflare obtains `env.HYPERDRIVE.connectionString` from OpenNext's request context and creates a request/render-scoped adapter client.
- Never put a request-bound Worker client or pool in module-global state, `globalThis`, or a synchronous proxy.
- OpenNext documents React `cache()` as a per-render/request memoization option for Server Components, not a process-wide singleton.
- Use the async Cloudflare context API only for contexts that require it; static/build-time code must not accidentally capture request-only bindings.
- Configure the Worker-side driver lifecycle in line with the selected adapter and Hyperdrive. OpenNext's example uses `maxUses: 1`; do not disconnect before awaited queries and transactions finish.
- Every route, server component, server action, auth callback, and shared service must use the correct runtime client. A partial conversion that leaves a Worker call path on the Vercel singleton is not acceptable.
- Pass transaction clients through nested calls. A helper invoked inside a transaction must not silently acquire another root client.

### Migration scope and checkpoints

The branch contains 169 API route handlers, plus server-rendered modules, metadata, server actions, and shared libraries. The API count is not the full database call graph. Migrate direct and indirect consumers as complete call paths, including auth and transaction-only helpers.

Before enabling Worker database access:
1. Verify exact aligned Prisma 7 package versions and peer ranges.
2. Implement the runtime-aware provider while retaining Vercel behavior.
3. Complete transaction-client propagation and auth migration.
4. Migrate all API, page, metadata, server-action, and background consumers.
5. Audit Redis, Sharp, Ably, and storage independently.
6. Review all remaining direct singleton imports and unsupported runtime dependencies.

Reference: https://opennext.js.org/cloudflare/howtos/db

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


## Prisma 7 source migration checkpoint (2027-01-02)

The following source changes are committed on the target branch:

- `package.json`: Prisma CLI, client, and PostgreSQL adapter are pinned to 7.10.1; `pg` is pinned to 8.16.3; `dotenv` and `@types/pg` are declared; ESM package mode is enabled.
- `next.config.js` was converted to `next.config.mjs` with equivalent options and the same development-only OpenNext initialization.
- PostCSS plugins moved into the supported `postcss` field in `package.json`, avoiding a CommonJS config under ESM mode.
- `prisma/schema.prisma` retains the existing `prisma-client-js` generator and all models, but removes datasource URL fields now owned by Prisma Config.
- `prisma.config.ts` loads environment variables, retains the migration directory and seed command, and prefers the unpooled migration URL.
- `lib/db/prisma.ts` now constructs the Vercel Node singleton with `PrismaPg`, `max: 1`, and a 20-second connection timeout.
- `prisma/seed.ts` now uses the PostgreSQL adapter.
- `lib/db/cloudflare.ts` introduces `withCloudflarePrisma(operation)`: it obtains the request's Hyperdrive binding through OpenNext, creates a non-global client with `maxUses: 1`, passes it to the operation, and schedules disconnect through the request execution context.

**Not yet complete:** the new Cloudflare helper has no application call sites yet. Existing API routes, auth, pages, metadata, server actions, and shared services still need to be migrated to pass the request-scoped client. Vercel's singleton remains the active default for legacy call sites. No build, install, test, lint, typecheck, preview, migration, or deployment has been run.


## First API request-context migration (2027-01-02)

`withRuntimePrisma(operation)` now selects the runtime deliberately:
- Cloudflare requests obtain OpenNext's active request context, require the `HYPERDRIVE` binding, create a non-global Prisma client using `maxUses: 1`, pass it to the route callback, and schedule disconnect with `ctx.waitUntil`.
- Vercel falls back to the existing bounded Node singleton only when `getCloudflareContext({ async: true })` fails and the runtime explicitly identifies itself as Vercel.
- A missing Hyperdrive binding in a Worker is an error; it must never silently fall back to the Vercel global client.

Migrated API handlers:
- `GET /api/announcements`
- `GET /api/banners`
- `GET /api/search`
- `GET /api/series`
- `GET /api/series/[slug]`
- `POST /api/series/[slug]/view`
- `GET /api/leaderboard` (passes the supplied client into `LeaderboardService.getLeaderboard`)

These handlers preserve their existing query filters, sort order, pagination, response shape, and status handling. This is only the first public API slice; the other API routes and all authenticated routes still need migration. The handler changes have not been built or tested.


## Eager-singleton import audit for migrated routes (2027-01-02)

The first API slice also required removing indirect eager imports of the Vercel singleton:

- `LeaderboardService` no longer imports `lib/db/prisma` at module evaluation. Its methods use an explicitly supplied client when available and dynamically load the Vercel singleton only for legacy callers that omit the client.
- `shouldSendNotification` follows the same pattern. Calls that receive the transaction client use it directly and do not load the Vercel singleton.
- The leaderboard API passes the request-selected client into `LeaderboardService.getLeaderboard`.

This prevents the migrated leaderboard route from accidentally constructing a module-global Node pool merely by importing its service module. Other services still require the same audit before they can be imported by Worker routes.


## Expanded public endpoint migration (2027-01-02)

The runtime-aware provider now covers eleven API handlers:

- `GET /api/announcements`
- `GET /api/banners`
- `GET /api/search`
- `GET /api/series`
- `GET /api/series/[slug]`
- `POST /api/series/[slug]/view`
- `GET /api/leaderboard`
- `GET /api/vip/plans`
- `GET /api/profile/[username]`
- `GET /api/profile/highlights/[username]`
- `POST /api/chapters/[chapterId]/view`

The added profile and chapter-view routes are public reads/tracking operations and do not import NextAuth. Their original filters, selected fields, ordering, response data, cache headers, and error responses are retained. The remaining authenticated routes are intentionally not mechanically rewritten because the active NextAuth handler still binds the Vercel singleton; auth and database request-context propagation must be migrated together.


## Authenticated API and session migration (2027-01-02)

The runtime-aware route set has expanded to 22 handlers. In addition to the public slice, these authenticated handlers now create one request-scoped database client and pass it to NextAuth and their database operations:

- `/api/auth/[...nextauth]` GET/POST handlers now create the NextAuth handler with the selected request client.
- Badge read/award.
- Avatar frame inventory/equip.
- Title inventory/equip.
- Banner effect equip.
- Chat bubble equip.
- Profile banner equip.
- Coin package catalogue.
- Profile view tracking/listing.
- Continue-reading history.
- Reading history GET/POST.
- Follow/unfollow and follower/following lists.

Auth refactor details:
- `createAuthOptions(db)` accepts a request-scoped Prisma client. Credentials authorization, brute-force checks, JWT refresh, and the Prisma adapter use that supplied client.
- The exported default `authOptions` no longer imports the Vercel Prisma singleton eagerly. Its JWT and credentials database callbacks resolve the active runtime client lazily.
- The brute-force helper no longer imports the Node singleton at module evaluation. Advisory-lock transactions still run on the supplied root client.
- Active-account guards now accept an injected root or transaction client and resolve the runtime provider only when called without one.
- Migrated routes pass the same request client into `getServerSession(createAuthOptions(db))` and their account guards.

These are source changes only. The authentication and route paths have not been typechecked or tested, and the remaining route handlers and transitive service imports still need migration.


## Wallet, inventory, and Shop runtime migration (2027-01-02)

The runtime-aware API set has expanded to 32 route files (out of 169 route files). The additional migrated endpoints are:

- Shop cosmetics catalogue and purchase.
- Coin balance.
- Coin transaction history.
- Inventory.
- VIP status.
- Voucher redemption.

The wallet service no longer eagerly imports the Vercel Prisma singleton. Read helpers accept a supplied root/transaction client; root-client mutations resolve through `withRuntimePrisma` when no client is supplied. The Shop route passes the request client through the wallet helpers and keeps its existing Serializable purchase transaction, ownership checks, founder-unlimited behavior, balance/ledger writes, and error mapping.

VIP grant and the leaderboard-reset, payment-expiry, and VIP-expiry cron routes also now use the runtime provider. VIP grant passes the same request client into its service; VIP expiry notification preference checks use the same request client before the Serializable notification transaction.

Voucher redemption still performs voucher claim, redemption creation, wallet update, and ledger write inside one transaction. No wallet logic or DB transaction was moved outside that atomic boundary.


## Route inventory correction (2027-01-02)

The migration inventory counts route files, not individual HTTP methods. There are 169 `route.ts` files under `app/api`; 32 route files currently use the runtime database provider. Some migrated files export multiple methods (for example GET/POST or GET/PUT). This count is not a claim that only 32 individual HTTP methods exist or that the remaining 137 files all directly use Prisma.


## Admin, account, and community-comment migration (2027-01-02)

The runtime-aware set has expanded to 135 API route files. This batch adds:

- Account roles.
- Admin announcement and banner management.
- Admin series, user, voucher, coin-package, coin-transaction, genre, and site-settings routes.
- Analytics and audit-log routes.
- Registration and change-password routes.
- Bookmark operations.
- Chapter detail and premium unlock.
- Comment create/list/delete, edit, reply, like, report, and reaction routes.

Shared service changes:
- AuditService now resolves the runtime provider lazily and accepts injected root/transaction clients.
- Comment access helpers accept a client and resolve the runtime provider only when omitted.
- The comment reaction and reply routes pass the request client into comment access checks and notification preference lookups.
- Registration and password changes pass the request client into brute-force protection.
- Admin helpers now verify sessions with `createAuthOptions(db)`, query roles using the same client, and retain their existing in-transaction authorization rechecks.

Routes with Node-only storage dependencies or a forced Node runtime have not been moved in this batch. Their Worker compatibility needs a separate implementation rather than a database-only wrapper.


## Community and Creator route migration (2027-01-02)

The 68 migrated route files now also include:

- Community directory, join/leave, member management, invitation listing/accept/decline, and message read/send.
- Creator earnings and genre catalogue.
- Creator chapter list/create, Novel content read/save, chapter settings read/update, and translation assignment.
- Admin chapter list/create.

These routes use the request-selected client for their database reads, writes, authorization checks, and existing transactions. Notification preference lookups in community messages and translation assignment receive the same client. Creator chapter settings and chapter creation retain Serializable transactions.

The following are still intentionally blocked from Worker routing because they import the current Node-oriented storage provider: admin payment review/proof verification, chapter deletion, chapter page-image management, and related image workflows. They must be migrated with a Worker-native storage provider, not by simply wrapping their database calls.


## Notifications and social posts (2027-01-02)

The migrated route inventory is now 71 of 169 API route files. The latest additions are:

- Notification list/create/read/update/delete handlers.
- Social post feed/create and post detail/edit/delete handlers.

Post mention notification fan-out now receives the same request-scoped client. The notifications route uses the same client for session callbacks, active-account checks, moderator/admin permission checks, and its Serializable notification-creation transaction.


## Post interaction API migration (2027-01-02)

The runtime-aware inventory is now 75 of 169 API route files. Post comment trees, post likes, post bookmarks, and post sharing now use the request-scoped client. Post visibility/block/follow access checks use the same client, and share notification preferences are checked through that client as well.

## Protected storage route migration checkpoint (2027-01-02)

- `app/api/storage/[...key]/route.ts` no longer imports the Vercel Prisma singleton.
- The route now runs its user, chapter-image, entitlement, and wait-unlock reads through `withRuntimePrisma`.
- NextAuth session construction for this route uses `createAuthOptions(db)`, and active-user validation receives the same runtime client.
- Existing proof ownership, role checks, unpublished chapter rules, premium entitlement checks, private no-store response headers, and watermark invocation remain in place.
- This does **not** establish full Worker storage compatibility: the storage provider still uses environment-selected S3 clients, and chapter watermarking still imports native `sharp`. Those are separate blockers and must not be bypassed or weakened.
- No storage objects, bindings, secrets, database records, migrations, builds, tests, previews, or deployments were changed or run.


## Creator, rewards, and moderation API migration (2027-01-02)

The request-scoped API inventory is now 91 of 169 route files. Newly migrated:

- Creator publication, revenue-scheme selection, statistics, translation inbox, translator directory, and series creation/listing.
- Daily Reward and Missions.
- Founder cosmetic catalogue and management.
- Moderator report review.
- Series rating and reporting.
- Story archive and privacy settings.
- Reader progress.

The MissionService no longer eagerly imports the Vercel singleton; mission progression/completion accepts the request client. Daily Reward keeps claim, reward grants, wallet ledger updates, and cosmetic entitlements in the same transaction. Notifications are sent after the claim commits and use the same request client for preference checks.


## Messaging, role requests, and notification preferences (2027-01-02)

The runtime-aware inventory is now 105 of 169 API route files. Added:
- Founder role-application review.
- User role applications and general requests.
- Notification read-state and preference management.
- Direct/group conversation list, group management, message list/send, read-state, typing, streak, and message reaction routes.

The conversation streak helper no longer eagerly imports the Vercel singleton. It accepts the request client and retains the Serializable transaction and bounded P2034 retry loop. Message routes also retain Ably event publication; the Ably HTTP client is still a separate Worker-runtime compatibility item and has not been verified by a Worker build.


## Sharing, user safety, and post-comment API migration (2027-01-02)

The runtime-aware API inventory is now 124 of 169 route files. Added:
- Sharing delivery list, prepare/send/complete, giveaway create/list/edit/claim/claim review/detail, and sharing inventory.
- User block/unblock/list, user report, and profile update.
- Post-comment like/unlike, reactions, edit/delete, and post reporting.

Sharing notification preferences and active-account checks receive the same request client. Post-comment visibility checks now use the same request client for post visibility, user blocks, and follow relationships. No image-storage route was included in this batch.


## Stories and Translator Studio route migration (2027-01-02)

The runtime-aware inventory is now 135 of 169 route files. Added Story archive/highlight/reply/report/save/view/viewers and archive-list endpoints, plus Translator assignment list and task list/review endpoints. Story replies pass the same request client into direct-message streak processing; translation notifications use the request client for preference checks.


## Payment runtime provider groundwork (2027-01-02)

PaymentService no longer imports or caches the module-global Vercel Prisma client. It accepts an explicit Prisma client for provider creation and all database operations; legacy callers resolve the active runtime provider lazily. The Manual QRIS provider now requires the caller's client and uses Web Crypto for cryptographically secure unique-amount candidates instead of Node's `randomInt`.

The payment history/checkout route, Tripay callback route, and Duitku webhook route now select the runtime database client. Provider HTTP calls remain outside database transactions; settlement writes and wallet ledger updates remain transactional. The payment proof route and admin proof-verification path still depend on the existing Node-oriented storage provider and are not Worker-ready.


## Route coverage count caveat (2027-01-02)

Earlier progress sections recorded incremental route-file counts. Some route files had already been changed before the latest audit, and several files contain multiple handlers or partial database/storage migrations. Those historical counts are not a verified current coverage total. Do not use them as a final percentage. The repository currently contains 169 API `route.ts` files; a fresh content-level inventory is required before reporting an exact number of fully Worker-compatible routes. A route that imports a runtime database helper but still imports a Node-only storage dependency is not counted as Worker-ready.


## Founder setup, rewards, and chapter wait runtime migration (2027-01-02)

- Founder bootstrap now uses the runtime database client and passes it into brute-force protection. Its Serializable single-Founder creation transaction remains unchanged.
- Founder reward and reading-maintenance routes now use the runtime provider; malformed extra closing braces in both route modules were corrected.
- Chapter wait no longer forces the Node.js runtime. Its HMAC wait tokens now use Web Crypto `crypto.subtle` and standard base64url helpers instead of Node `crypto` and `Buffer`. The existing token payload, expiry checks, signature verification, and chapter entitlement write remain intact.

## Worker storage, cache, watermark, and messaging adapters (2027-01-02)

Source-only runtime adapters added after the database migration checkpoints:

- `lib/storage/provider.ts` resolves storage per request. Workers can use an `ELLARIA_BUCKET` R2 binding without eagerly importing Node filesystem or S3 SDK modules. Node/Vercel continues to load existing Local/R2/B2 providers lazily.
- The Worker R2 adapter supports object upload, metadata lookup, deletion, listing, and direct reads. Protected proof/chapter objects still pass through the authenticated storage API and retain owner, role, publication, premium entitlement, and wait-unlock checks.
- The Worker R2 adapter requires an `ELLARIA_BUCKET` binding. It has intentionally **not** been added to `wrangler.jsonc` or configured in Cloudflare because production resource changes require explicit approval. Worker storage is not operational until that binding is approved and configured.
- The project's existing Wrangler configuration already has the Cloudflare Images binding `IMAGES`. Chapter watermarking now uses its text-overlay pipeline on Workers; Node/Vercel retains Sharp. A missing Worker Images binding throws rather than serving unwatermarked chapter pages.
- Redis cache and rate-limit operations can use `REDIS_REST_URL` and `REDIS_REST_TOKEN` from Worker environment/secrets. Rate-limit increments use one atomic Redis Lua operation with expiry. Without REST configuration, the bounded isolate-local fallback remains best-effort.
- Ably conversation events now publish through the HTTPS REST endpoint with server-side Basic authentication; the API key remains server-only.
- Cloudinary signatures and upload IDs now use Web Crypto and the Worker global UUID API.
- Founder bulk import, watermark API, orphan-storage maintenance, admin/creator chapter image management, admin chapter updates/deletion, and creator chapter deletion now use the runtime database provider.

Still blocked or pending:
- Direct-message media upload/download routes now use Web Crypto SigV4 against the R2 S3 endpoint on Workers; their three API routes no longer force Node runtime. The AWS SDK implementation remains isolated for Node/Vercel.
- The Worker R2 binding is not configured; do not claim storage migration is operational until it is approved and tested.
- The Worker Images watermark path and REST integrations are source changes only and have not been tested in a Worker runtime.
- The API and server-rendered migration slices have been implemented. A fresh content-level audit of all route call graphs and runtime-only dependencies is still required before claiming complete Worker compatibility.
- No build, test, lint, typecheck, preview, migration, or deployment has been run.


## Server-rendered page and shared-library migration (2027-01-02)

The 15 previously identified DB-backed server-rendered modules now obtain the runtime client through `withRuntimePrisma` or a scoped helper: home, series detail/metadata, public and private profiles, profile connections and visitors, chapter reader, admin dashboard, Founder layout, Moderator dashboard, reading maintenance, creator publish pages, Trending, and VIP.

The shared-library audit removed eager Node singleton imports from the auth, wallet, comments, audit, notifications, mission, leaderboard, VIP, streak, payment, user-activity, and Telegram settings helpers. `lib/db/prisma.ts` remains the intentional Vercel Node singleton and is loaded lazily only for Node runtime fallback. No server actions using direct Prisma imports were found in the app source tree.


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
