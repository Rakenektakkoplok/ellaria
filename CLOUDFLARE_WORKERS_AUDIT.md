# Cloudflare Workers Compatibility Audit

Date: 2027-01-02  
Branch: `feature/cloudflare-workers-compat`  
Audited head: `8142fb2102aeb9cfcf63f886b5d4a63d70190b66`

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

## Blocking issue: Prisma runtime architecture

The current Prisma singleton cannot safely be switched to Hyperdrive by changing only `lib/db/prisma.ts`.

OpenNext's current database guidance says that Prisma versions before 6.16 using `prisma-client-js` require `previewFeatures = ["driverAdapters"]`, and PostgreSQL should use `PrismaPg` from `@prisma/adapter-pg`. Its Hyperdrive example obtains the binding from the Cloudflare request context and creates a request-scoped client (with a separate async helper for static/ISR paths).

The current application has a shared global `prisma` import pattern. Static inspection of core `lib/` modules confirms that this singleton is used across authentication, audit logging, wallet transactions, comment access, leaderboards, reading maintenance, messaging/streaks, missions, notifications, payment handling, brute-force protection, settings, active-user checks, and VIP services. Some of these paths use interactive transactions. NextAuth's Prisma adapter is also constructed once from the same global client.

Therefore, adding a driver adapter to the existing singleton without refactoring and auditing all call sites would risk breaking request isolation, authentication, transactions, and static rendering. This audit intentionally does not make that unsafe partial change.

There is also an open, reported OpenNext issue describing Hyperdrive socket/proxy failures when `pg` / `@prisma/adapter-pg` is bundled by OpenNext. This must be reproduced or otherwise resolved in an isolated preview before relying on Hyperdrive for production traffic.

## Expanded source inventory (static inspection)

The branch tree contains 170 files under `app/api/`. All 170 route/router source files were inspected for imports of the Prisma singleton, NextAuth configuration/session helpers, Prisma runtime types, and shared database-backed services. The inspection found direct singleton imports across a broad spread of route groups, including admin, creator, coins, comments, community, messaging, posts, profiles, reading, sharing, stories, translator, VIP, storage, and user settings. A number of these routes also call `getServerSession(authOptions)`, so the migration cannot be limited to data-access modules.

The `lib/` source inventory also confirms shared singleton imports in the service layer. Transaction-using services include wallet, leaderboard, messaging streak, missions, payments, brute-force protection, and VIP logic. These need to preserve transaction-client semantics and isolation during any request-scoped refactor.

The auth configuration is especially sensitive: `lib/auth/auth.ts` constructs `PrismaAdapter(prisma)` at module initialization and the CredentialsProvider callbacks query and update users through that same module-global client. The NextAuth route simply creates one handler from the shared `authOptions`. The application uses JWT sessions, but credentials authorization and JWT refresh still require database access. A Cloudflare-safe database provider must account for these callbacks and the adapter lifecycle rather than assuming middleware is the only auth database touchpoint.

The current migration guard in `scripts/deploy-migrations.cjs` explicitly exits without running migrations whenever `VERCEL` is not set. This means the existing Cloudflare build path will skip migrations, as intended. No migration files or schema definitions were changed.

## Additional runtime compatibility areas still requiring review

The repository tree contains 446 files. In addition to Prisma, the application uses runtime integrations that need explicit Worker validation, including:

- Node.js crypto imports in payment-related services (including `node:crypto` use in manual payment and payment services)
- Redis via `ioredis` (currently instantiated at module load when `REDIS_URL` is present; compatibility and connection lifecycle are unverified)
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
3. Verify Prisma 5.14 driver-adapter compatibility and transaction behavior; upgrade Prisma only as a separately reviewed change if required.
4. Resolve the OpenNext + Hyperdrive bundling/socket issue in a minimal isolated reproduction before integrating it into the full app.
5. Audit Redis, Ably, storage, crypto, and image processing under the Workers runtime.
6. Only after all source changes are committed, run the agreed build and preview checks. Do not deploy until the preview passes application-level checks.

## Official references

- OpenNext database guide: https://opennext.js.org/cloudflare/howtos/db
- Cloudflare OpenNext adapter guide: https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/
- Cloudflare Hyperdrive Prisma guide: https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/prisma-orm/
- OpenNext issue on Hyperdrive bundling/proxy failures: https://github.com/opennextjs/opennextjs-cloudflare/issues/1322

