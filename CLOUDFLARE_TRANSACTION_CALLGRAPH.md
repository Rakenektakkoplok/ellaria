# Cloudflare Transaction Call-Graph Findings

Status: source inspection checkpoint. No runtime code or dependencies changed.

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
| Leaderboard | `calculateAndResetLeaderboard` deletes/rebuilds entries, grants VIP, and sends notifications inside one transaction | Notification preference query currently escapes to the global Prisma client. Resolve preference before transaction or pass the transaction client explicitly. |
| Messaging streak | `updateConversationStreak` validates message/conversation and updates streak records in a Serializable transaction, retrying P2034 up to three attempts | Preserve Serializable isolation and retry behavior. All DB work within transaction must use the provided `tx`. |
| Payment webhook/status | `processPaymentInternal` changes payment state, grants wallet Coins, checks notification preferences, and writes notification inside one transaction | Preference lookup currently uses global Prisma; make it transaction-aware. Preserve idempotent status transition and wallet grant. |
| Manual payment approval | `manualApprove` changes status, grants Coins, and creates notification in one transaction | Keep approval transition and ledger grant atomic. |
| Brute-force | `consumeAttempt` and successful `recordAttempt` use transaction-scoped PostgreSQL advisory lock plus attempt reads/writes | Lock and dependent statements must use one transaction connection. Do not replace with isolate-local memory. |
| VIP | `grantVIP` uses Serializable transaction for target/plan/actor checks, expiry extension, upsert, and notification | Preference lookup currently occurs before transaction, which avoids nested global-client access but means the preference may change before commit. Decide whether this is acceptable or move to transaction-aware helper. |

## Notification helper contract

Current `shouldSendNotification(userId, type, now?)` imports global `prisma` and reads `siteSetting`.

It should become an explicitly database-bound helper, for example:

- `shouldSendNotification(db, userId, type, now?)`, where `db` is a narrowly typed Prisma client/transaction-compatible interface; or
- a pair of clearly named helpers for runtime client and transaction client.

Do not add a hidden fallback to the global singleton when a transaction client is expected. The helper should remain fail-closed on invalid/missing preferences, unknown categories, and errors, matching current behavior.

Call-site decisions:
- Leaderboard: pass `tx` if the preference read must share transaction consistency; otherwise prefetch all relevant preferences before entering the write transaction and keep notification creation atomic.
- Payment: pass `tx` or prefetch preference before the transaction. Avoid opening a second DB connection from inside the transaction callback.
- Missions: preference check and notification currently happen after the reward transaction commits. Preserve this post-commit behavior unless product semantics explicitly change.
- VIP: preference check currently happens before transaction. Preserve that boundary unless a deliberate consistency decision is made.

## Authentication boundary

- `authOptions` is currently module-scoped and captures the global Prisma client.
- Credentials authorization calls brute-force services and reads/updates the user using the global client.
- JWT callback queries the DB on refresh and invalidates deleted users or changed `sessionVersion`.
- The NextAuth route creates a module-level handler from module-level options.

Therefore the database provider migration must include auth options construction, Credentials DB access, brute-force injection, JWT refresh, adapter construction, and route handler lifecycle. A provider swap in `lib/db/prisma.ts` alone is insufficient.

## Dependency findings

Repository package manifest currently pins:
- `prisma`: `5.14.0`
- `@prisma/client`: `5.14.0`

It does not declare:
- `@prisma/adapter-pg`
- `pg`
- `@types/pg`

The current Prisma adapter documentation says PostgreSQL driver support begins at Prisma 5.4.2, so Prisma 5.14.0 is within the broad supported version range. However, exact package metadata and peer/dependency requirements for `@prisma/adapter-pg@5.14.0` were not confirmed in this inspection. A historical release page confirms a 5.14.0 release announcement, but it does not prove installable package metadata or exact transitive dependency constraints.

**Decision:** do not add the adapter, `pg`, or type packages yet. Verify exact npm package metadata, Hyperdrive's minimum supported pg version, and OpenNext bundling behavior before editing the manifest. There is no lockfile in the inspected repository tree, so package-manager/lockfile policy must also be established before dependency installation.

## Next implementation gates

1. Resolve exact adapter/driver package compatibility.
2. Refactor notification helper to accept an explicit DB interface and migrate all call sites.
3. Introduce a provider contract with separate Vercel and request-bound Cloudflare implementations.
4. Migrate services and transaction call graphs without changing transaction semantics.
5. Refactor authentication as one cohesive unit.
6. Migrate DB-backed app routes/pages/metadata and runtime integrations.
7. After source changes are complete, perform the separately authorized verification stage.

## Guardrails

No builds, tests, lint, typecheck, previews, deployments, migrations, DB writes, or production configuration changes were run or made during this inspection.
