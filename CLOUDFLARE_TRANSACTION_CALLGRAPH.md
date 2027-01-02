# Cloudflare Transaction Call-Graph Findings

Status: initial runtime-client injection added to auth, brute-force, wallet, mission, leaderboard, VIP, payment, messaging-streak, and active-user service entry points; the request-bound DB provider and full caller migration remain incomplete.

Branch: `feature/cloudflare-workers-compat`

## Scope inspected

- `lib/coins/wallet.service.ts`
- `lib/missions/mission.service.ts`
- `lib/leaderboard/leaderboard.service.ts`
- `lib/messages/streak.ts`
- `lib/payments/payment.service.ts`
- `lib/security/bruteforce.ts`
- `lib/vip/vip.service.ts`
- `lib/notifications/shouldSendNotification.ts`
- `lib/auth/auth.ts`
- `app/api/auth/[...nextauth]/route.ts`
- `package.json`

## Transaction-sensitive paths

| Area | Transaction behavior | Required migration condition |
|---|---|---|
| Wallet | `addCoins`, `removeCoins`, and `addCoinsInTransaction` | Keep wallet balance, mirrored user Coins, and ledger writes atomic. Transaction helper already accepts `Prisma.TransactionClient`. |
| Missions | `checkAndCompleteMissions` claims completion and grants Coins/EXP/items/frames/titles/banners in one transaction | Preserve claim-once behavior and reward atomicity. Keep notification write outside only if intentionally post-commit. |
| Leaderboard | `calculateAndResetLeaderboard` deletes/rebuilds entries, grants VIP, and sends notifications inside one transaction | Implemented: `shouldSendNotification` accepts an optional Prisma client/transaction client; this path passes `tx`, keeping the preference read and notification write on the same transaction. |
| Messaging streak | `updateConversationStreak` validates message/conversation and updates streak records in a Serializable transaction, retrying P2034 up to three attempts | Preserve Serializable isolation and retry behavior. All DB work within transaction must use the provided `tx`. |
| Payment webhook/status | `processPaymentInternal` changes payment state, grants wallet Coins, checks notification preferences, and writes notification inside one transaction | Implemented: `shouldSendNotification` receives `tx`, keeping the preference read inside the same transaction. Preserve idempotent status transition and wallet grant. |
| Manual payment approval | `manualApprove` changes status, grants Coins, and creates notification in one transaction | Keep approval transition and ledger grant atomic. |
| Brute-force | `consumeAttempt` and successful `recordAttempt` use transaction-scoped PostgreSQL advisory lock plus attempt reads/writes | Lock and dependent statements must use one transaction connection. Do not replace with isolate-local memory. |
| VIP | `grantVIP` uses Serializable transaction for target/plan/actor checks, expiry extension, upsert, and notification | Preference lookup currently occurs before transaction, which avoids nested global-client access but means the preference may change before commit. Decide whether this is acceptable or move to transaction-aware helper. |

## Notification helper contract

Current helper signature is `shouldSendNotification(userId, type, now?, db?)`. It retains the global Prisma client as the default for existing non-transaction call sites, while allowing an explicit `PrismaClient` or `Prisma.TransactionClient` to be supplied.

Implemented call-site changes:
- Leaderboard passes `tx`, so preference reads and notification writes use the same transaction client.
- Payment processing passes `tx`, so the preference lookup no longer opens an independent global-client query from inside the transaction callback.

The helper remains fail-closed on invalid/missing preferences, unknown categories, and errors. Existing non-transaction call sites continue to use the default client.

Remaining call-site boundaries:
- Missions: preference check and notification still happen after the reward transaction commits. Preserve this post-commit behavior unless product semantics explicitly change.
- VIP: preference check still happens before the transaction. This avoids nested global-client access; consistency semantics remain an explicit decision.

## Authentication boundary

- `createAuthOptions(db)` now builds options against an explicit Prisma client; the compatibility export `authOptions` still uses the global Vercel singleton.
- `createAuthHandler(db)` now exposes handler construction for a future request-bound runtime, while the active route remains module-scoped on Vercel.
- Credentials authorization now passes its supplied client to brute-force protection and uses that client for user reads/updates.
- Brute-force methods accept an explicit Prisma client while retaining the global singleton as the default for all existing callers.
- JWT callback queries the DB on refresh and invalidates deleted users or changed `sessionVersion`.
- The NextAuth route creates a module-level handler from module-level options.

Therefore the database provider migration must include auth options construction, Credentials DB access, brute-force injection, JWT refresh, adapter construction, and route handler lifecycle. A provider swap in `lib/db/prisma.ts` alone is insufficient.

## Dependency findings

Repository package manifest has now been updated on the feature branch:
- `prisma`: `7.10.1`
- `@prisma/client`: `7.10.1`
- `@prisma/adapter-pg`: `7.10.1`
- `pg`: `8.16.3`
- `@types/pg`: `^8.15.5`
- `dotenv`: `17.2.2`

The matching Prisma packages are aligned, and the pg version meets Hyperdrive's documented 8.16.3 minimum. The package upgrade is source-committed only: packages have not been installed, and no build/typecheck/test has been run. The repository still has no lockfile.

## Next implementation gates

1. Resolve exact adapter/driver package compatibility.
2. Notification helper accepts an explicit transaction client; payment and leaderboard transaction call sites have been migrated. Review remaining call-site boundaries during the provider refactor.
3. Introduce a provider contract with separate Vercel and request-bound Cloudflare implementations.
4. Migrate services and transaction call graphs without changing transaction semantics.
5. Refactor authentication as one cohesive unit.
6. Migrate DB-backed app routes/pages/metadata and runtime integrations.
7. After source changes are complete, perform the separately authorized verification stage.

## Guardrails

No builds, tests, lint, typecheck, previews, deployments, migrations, DB writes, or production configuration changes were run or made during this inspection.


## Auth injection implementation checkpoint

Committed groundwork:
- Explicit Prisma-client parameters are supported by the brute-force service.
- Auth options and the NextAuth handler can be constructed from a supplied client.
- The existing Vercel route remains on the module-level singleton for behavior continuity.

Remaining blockers:
- The active route is not request-bound and does not call the Cloudflare provider.
- Types still reference Prisma 5's `@prisma/client`.
- The Prisma 7 dual-client dependency upgrade and request-scoped provider are not implemented.
- No build, test, lint, typecheck, preview, or deployment was run.


## Runtime-client injection progress (source-only, not Worker activation)

The following service entry points now accept an optional explicit Prisma client while preserving the existing module singleton as their default for current Vercel callers:

- Wallet reads and writes: `getWallet`, `hasUnlimitedCoins`, `getCoinBalance`, `addCoins`, `removeCoins`, `transferCoins`, and `refundCoins`. The existing `addCoinsInTransaction(tx, ...)` remains transaction-client based.
- Mission progression and completion, including the active-user check and post-commit notification preference lookup.
- Leaderboard rebuild and reads. Its transaction continues to use the transaction client for all work inside the transaction.
- VIP lookup, grant, and expiry operations. Serializable isolation remains unchanged.
- Payment creation, webhook processing, status lookup, manual approval/rejection, and the internal payment-processing transaction. External provider calls remain outside the database transaction.
- Conversation streak updates. Serializable isolation and the existing P2034 retry loop remain unchanged.
- Active-user lookup and brute-force protection.
- Auth options and handler factories described in the database contract.

These optional parameters are compatibility groundwork only. Existing callers still omit the parameter and therefore still use the Vercel singleton. A Cloudflare request must not be routed through these methods until it can supply a correctly generated Worker client for that request.

## Remaining high-risk migration work

- Audit and migrate all call sites to pass the request-selected client; otherwise optional defaults silently continue using the Vercel singleton.
- Replace Prisma 5 types with aligned Prisma 7 generated Node/Worker types after dependency compatibility is proven.
- Ensure helpers called inside an interactive transaction receive the transaction client rather than the root client.
- Migrate the rest of the direct Prisma consumers across API routes, shared services, pages, and metadata.
- Implement the async Hyperdrive provider and request-bound route lifecycle before enabling any Worker database route.


## Optional Redis cache lifecycle hardening (2027-01-02)

`lib/cache/redis.ts` no longer constructs an `ioredis` client during module evaluation. The Node TCP client is dynamically imported and initialized on the first cache operation, with lazy connection, bounded retry behavior, and the existing fail-open cache semantics. A Redis connection failure returns a cache miss/no-op rather than breaking the underlying database-backed operation.

This removes module-import-time socket creation from shared route graphs and reduces one Worker initialization hazard. It does **not** make `ioredis` a supported Cloudflare transport: the TCP client still requires a compatible Node runtime and a reachable Redis endpoint. A Worker-native REST/cache binding remains a separate integration task; do not enable Redis-dependent Worker paths based on this change alone.

## Additional direct-service database injection (2027-01-02)

The following shared-library entry points now accept an explicit Prisma client while preserving the existing Vercel singleton as the default for unchanged callers:

- `lib/posts/ensure-active-user.ts`: active post-user lookup.
- `lib/comments/access.ts`: accessible-comment and chapter-discussion access checks; both queries use the supplied client consistently.
- `lib/audit/audit.service.ts`: audit log writes and paginated log reads.
- `lib/maintenance/reading.ts`: reading-maintenance settings lookup.
- `lib/settings/telegram.ts`: active Telegram community URL lookup.
- `lib/payments/ManualQRIS.ts`: constructor injection for the database used by unique-amount reservation; the existing no-argument provider construction remains compatible through the default singleton.

All existing authorization predicates, selected fields, error behavior, Serializable transaction isolation, and P2034 retry handling in ManualQRIS were preserved. These changes are injection groundwork only: existing callers still omit the explicit client unless separately migrated, and no Cloudflare request-bound provider exists yet.


### Manual payment provider client propagation

The ManualQRIS constructor injection is now wired through `PaymentService`: `createProvider(providerName, db)` supplies the caller's database client to `ManualQRISProvider`, and `createPayment(..., db)` selects the provider with that same client. The static provider cache is retained only when the caller uses the existing module singleton (`db === prisma`); explicitly supplied clients are never captured by the module-level cache. This preserves the current Vercel warm-instance behavior while preventing a future request-scoped client from being retained across requests.

Webhook and status-check provider construction also receives the explicit database argument, while the currently supported external webhook providers remain stateless with respect to Prisma. No provider network call was moved into a database transaction.

## Transaction-client propagation pass (2027-01-02)

The following read-oriented helpers now accept either the Vercel root `PrismaClient` or a caller-owned `Prisma.TransactionClient`, while retaining the existing singleton default for unmigrated Vercel callers:

- `AuditService.log` and `AuditService.getLogs`
- `findAccessibleComment` and `canAccessChapterDiscussion`
- `isActivePostUser` and `isActiveUser`
- `getActiveTelegram`
- `getReadingMaintenance`
- `VIPService.getActiveVIP`, `isVIP`, `getBenefits`, and `expireVIP`
- `LeaderboardService.getLeaderboard`

These helpers only use delegates available on both root and transaction clients; transaction-owning methods such as VIP grant, leaderboard rebuild, and brute-force reservation continue to require a root client because they open their own transaction. Do not pass a transaction client to those methods.

This is an incremental compatibility layer, not request-scoped Cloudflare wiring. The imports still reference the current generated `@prisma/client`, and the module-global Vercel singleton remains active. No Prisma dependency, schema, migration, or runtime binding was changed. Build/type verification remains intentionally deferred under the project's verification gate.

## Wallet read-helper propagation (2027-01-02)

The read/setup helpers `getWallet`, `hasUnlimitedCoins`, and `getCoinBalance` now accept either a root `PrismaClient` or a `Prisma.TransactionClient`. This allows callers already inside a transaction to reuse the same transaction connection for wallet reads and wallet upsert.

The mutation helpers `addCoins`, `removeCoins`, `transferCoins`, and `refundCoins` intentionally remain root-client operations because they own their atomic transaction. `addCoinsInTransaction` remains the explicit transaction-scoped mutation primitive. Do not broaden these signatures to accept a transaction client unless their transaction ownership is redesigned first.

This change does not activate a Cloudflare database provider or alter Prisma generation. The existing Vercel singleton remains the default for legacy call sites.

## Brute-force status read propagation (2027-01-02)

`BruteForceProtection.getRemainingAttempts` now accepts a root or transaction Prisma client because it performs only a count query. The reservation and successful-login clearing methods intentionally remain root-client-only: both acquire a PostgreSQL transaction-scoped advisory lock and own the transaction that protects the operation.


## Prisma 7 and Hyperdrive source checkpoint (2027-01-02)

- Prisma CLI, client, and adapter are now aligned at 7.10.1; `pg` is pinned at 8.16.3.
- The schema datasource URLs moved into `prisma.config.ts`; the schema models and migration history were not changed.
- The Vercel client and seed script now use the PostgreSQL adapter.
- `lib/db/cloudflare.ts` adds a callback-based request-scoped Hyperdrive client factory and defers disconnect using the request execution context.
- The helper is not wired into any API route yet. No Worker route should be considered database-ready.
- No package install, lockfile generation, build, test, lint, typecheck, preview, deployment, or migration has been run.


## Runtime provider and first public API slice (2027-01-02)

`lib/db/cloudflare.ts` now exports `withRuntimePrisma(operation)`. It uses OpenNext request context and Hyperdrive on Cloudflare, and only falls back to the Vercel singleton when the runtime explicitly reports `VERCEL=1/true`. A missing Worker context or Hyperdrive binding is not silently converted into a Node-client fallback.

Seven public handlers now use the provider:
- announcements
- banners
- search
- series list
- series detail
- series view tracking
- leaderboard (with explicit client injection into `LeaderboardService.getLeaderboard`)

No authenticated route has been migrated yet. NextAuth still constructs its handler and adapter against the Vercel singleton. All other direct DB routes, server components, metadata, server actions, and background jobs remain in scope. This slice is source-only and has not been built or tested.


## Avoiding transitive singleton imports in the first Worker slice

The leaderboard route's explicit client injection was not sufficient by itself because its service module and notification helper previously imported the global Prisma singleton at module evaluation. Both modules now defer loading the Vercel singleton until a legacy caller omits the explicit client. The Worker leaderboard path supplies the request-scoped client, so those dynamic Node-client imports are not executed.


## Public API slice expanded to eleven handlers

In addition to the original seven handlers, these public endpoints now use `withRuntimePrisma`:

- VIP plan catalogue
- Public profile detail
- Public profile story highlights
- Chapter view tracking

This increases the migrated set to eleven of 169 route handlers. The other 158 routes have not been declared migrated; some may not directly access Prisma, and many require authentication, storage, or other runtime work to be handled as a cohesive vertical slice.


## Authenticated request-scoped route slice (2027-01-02)

The runtime-aware route count is now 22 handlers, including auth GET/POST, badge operations, cosmetics inventory/equip routes, coin packages, profile views, continue-reading, history, and follow operations.

The auth options factory accepts the selected request database client. The default exported options avoid importing the Vercel Prisma singleton at module evaluation and resolve the runtime provider lazily for legacy session readers. The NextAuth route itself creates a handler per request. Brute-force protection and active-user guards no longer eagerly import the global Node client.

All migrated routes preserve their existing access checks, transaction boundaries, and response behavior in source. They have not been built or tested. The other 147 route handlers are not yet declared migrated; further work must classify routes that do not touch Prisma and migrate authenticated routes together with their service dependencies.


## Shop and wallet request-scoped migration

The request-scoped API set is now 32 route files out of 169. The Shop cosmetics catalogue/purchase path, coin balance/history, inventory, VIP status, and voucher redemption now use the runtime database provider.

Wallet helpers no longer eagerly import the Vercel singleton. The Shop request passes its selected client into wallet reads; voucher reward mutation continues using the existing transaction-scoped `addCoinsInTransaction` helper. The Serializable Shop purchase and voucher atomicity boundaries remain unchanged in source. No build or test has been run.


## VIP and cron migration inventory

The VIP grant route now uses the request client for actor/target/plan checks and passes it into the VIP service. The VIP service no longer eagerly imports the Vercel singleton; its read and grant methods resolve through the runtime provider when no client is supplied. Leaderboard reset, payment expiry, and VIP expiry cron routes also use the runtime provider. VIP expiry passes the request client into notification preference checks and keeps its Serializable transaction.

**Counting convention:** the project has 169 API `route.ts` files; 32 route files currently use the runtime provider. Several files contain more than one HTTP method. The remaining 137 files are not necessarily all database-backed; each still needs classification and any required indirect-service migration.


## Admin and comment route migration

The request-scoped provider now covers 135 API route files. Newly migrated areas include admin announcement/banner/series/user/voucher/coin-package/coin-transaction/genre/settings management, account roles, analytics, audit logs, registration/password changes, bookmarks, chapter detail/unlock, and the comment CRUD/reaction/report endpoints.

AuditService and comment access helpers no longer eagerly import the Vercel singleton. The migrated comment routes pass the request client through access checks and notification preferences. Registration/password-change paths pass the same client into brute-force checks.

Node-only storage routes and forced-Node routes are deliberately left out until their runtime dependencies are replaced or isolated.


## Community and Creator API migration

Community directory/join/member/invitation/message routes now use request-scoped Prisma. Creator earnings, genres, chapter management, Novel content, chapter settings, and translation assignment routes have also been migrated, with the same client passed to authorization and notification helpers. Admin chapter list/create is included.

The image/storage-dependent admin payment, chapter deletion, and chapter image routes remain outside the Worker slice until the Node-oriented storage provider is replaced. This avoids introducing a Worker route that still imports unsupported Node filesystem/image dependencies.


## Notifications and social post route migration

The request-scoped provider now covers 71 of 169 API route files. Notification management and social post feed/create/detail/edit/delete routes have been migrated. Post mention fan-out and notification permission/session checks use the same request client; the notification create transaction and live-role recheck remain intact.


## Post interaction routes

The post comment, like/unlike, bookmark/unbookmark, and share endpoints now use the request-scoped database client, including their post visibility, block, and follower access checks. Post sharing notification preferences also use the same client. Route-file inventory: 75 of 169.


## Creator, rewards, moderation, and reader progress

The runtime-aware provider now covers 91 of 169 API route files. Creator publication/revenue/stats/translation and series routes, Daily Reward, Missions, Founder cosmetics, Moderator reports, series rating/report, Story archive/privacy, and reader progress are now request-scoped.

MissionService resolves its DB lazily and accepts explicit clients. Daily Reward still performs claim, wallet ledger, EXP, inventory, frame, title, and banner rewards atomically; notification preference checks occur after commit using the same request client.


## Messaging and notification API migration

The request-scoped provider now covers 105 of 169 API route files. Direct/group messaging, group management, message read-state, typing, streak and reactions are migrated. The streak helper uses the supplied client, retaining Serializable transaction/retry behavior. Ably event publishing remains present but its Worker compatibility has not been verified.


## Sharing, user safety, and post-comment route migration

The request-scoped provider now covers 124 of 169 API route files. Sharing deliveries/giveaways/inventory, user block/report/profile update, and post-comment interaction/report routes are migrated. Their authorization, access-control, notification-preference and transaction calls use the request client.


## Stories and Translator Studio

The request-scoped provider now covers 135 of 169 API route files. Story management, views, replies, reports, saves, highlights and archive routes are migrated. Translator assignment and task review endpoints are migrated with the request client passed to notification preference checks.


## Payment service runtime changes

PaymentService now receives the runtime-selected database client instead of holding a module-global singleton/provider cache. Manual QRIS unique-amount generation uses Web Crypto. Checkout, payment history, Tripay webhook, and Duitku webhook paths use request-scoped DB access. External provider calls remain outside database transactions; payment settlement and wallet ledger writes remain atomic. Proof-image routes remain blocked by the current Node-oriented storage provider.


## Route coverage count caveat (2027-01-02)

Earlier progress sections recorded incremental route-file counts. Some route files had already been changed before the latest audit, and several files contain multiple handlers or partial database/storage migrations. Those historical counts are not a verified current coverage total. Do not use them as a final percentage. The repository currently contains 169 API `route.ts` files; a fresh content-level inventory is required before reporting an exact number of fully Worker-compatible routes. A route that imports a runtime database helper but still imports a Node-only storage dependency is not counted as Worker-ready.


## Founder setup, rewards, and chapter wait runtime migration (2027-01-02)

- Founder bootstrap now uses the runtime database client and passes it into brute-force protection. Its Serializable single-Founder creation transaction remains unchanged.
- Founder reward and reading-maintenance routes now use the runtime provider; malformed extra closing braces in both route modules were corrected.
- Chapter wait no longer forces the Node.js runtime. Its HMAC wait tokens now use Web Crypto `crypto.subtle` and standard base64url helpers instead of Node `crypto` and `Buffer`. The existing token payload, expiry checks, signature verification, and chapter entitlement write remain intact.


## Server-rendered page and shared-library migration (2027-01-02)

The 15 previously identified DB-backed server-rendered modules now obtain the runtime client through `withRuntimePrisma` or a scoped helper: home, series detail/metadata, public and private profiles, profile connections and visitors, chapter reader, admin dashboard, Founder layout, Moderator dashboard, reading maintenance, creator publish pages, Trending, and VIP.

The shared-library audit removed eager Node singleton imports from the auth, wallet, comments, audit, notifications, mission, leaderboard, VIP, streak, payment, user-activity, and Telegram settings helpers. `lib/db/prisma.ts` remains the intentional Vercel Node singleton and is loaded lazily only for Node runtime fallback. No server actions using direct Prisma imports were found in the app source tree.
