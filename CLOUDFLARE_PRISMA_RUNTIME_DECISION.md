# Cloudflare Prisma runtime decision

Date: 2027-01-02  
Applies to: `feature/cloudflare-workers-compat`  
Status: selected generator/config strategy implemented on the feature branch; request-scoped helper exists but is not wired into app call sites

## Decision

For the first Cloudflare-compatible migration, keep the Prisma 7 `prisma-client-js` generator and use the OpenNext Cloudflare adapter's Prisma compatibility patch. Do **not** switch this Next.js 15 application to the Prisma 7 `prisma-client` generator yet.

Reasons:

1. The repository currently uses Next.js 15.5.31 and OpenNext Cloudflare 1.21.2.
2. OpenNext's current database guide says Prisma 7's `prisma-client` generator emits a Worker-compatible WASM client, but Next.js 15's default webpack build cannot bundle its WASM module; the guide recommends `next build --turbopack` for that generator.
3. The same OpenNext guide explicitly documents the legacy `prisma-client-js` generator as still available in Prisma 7. It must have no custom output path so OpenNext can patch the generated client. OpenNext 1.20.15 and later handles the package build target without a custom Next config change.
4. Keeping `prisma-client-js` avoids a broad generated-import rewrite across the application's existing `@prisma/client` imports. It is a lower-risk bridge for the current Next.js 15 stack.

This is a deliberate compatibility choice, not a recommendation for new applications. Revisit the new `prisma-client` generator when Ellaria upgrades to a compatible Next.js/Turbopack build path.

## Prisma 7 package and adapter requirements

- Implemented in source: `prisma`, `@prisma/client`, and `@prisma/adapter-pg` are pinned to 7.10.1; `pg` is pinned to 8.16.3 (Hyperdrive's minimum); `@types/pg` is declared.
- Prisma 7 PostgreSQL clients in the Vercel runtime and seed script now use `PrismaPg`.
- ESM package mode is enabled. The Next.js config is `next.config.mjs`; PostCSS configuration is the package.json `postcss` object; the existing `.cjs` migration guard remains CommonJS.
- Prisma CLI connection configuration moved to `prisma.config.ts`; datasource URL fields were removed from the schema while all models and migrations were left intact.
- Preserve pooled runtime URL versus unpooled migration URL semantics and the existing Vercel-only migration guard.
- These changes are not yet installed or verified; no lockfile exists in the repository.

## Runtime provider contract

- Vercel keeps its existing warm Node.js Prisma singleton and current connection budget.
- Cloudflare must create a new adapter-backed Prisma client per request/render scope using OpenNext `getCloudflareContext()` and `env.HYPERDRIVE.connectionString`.
- A Cloudflare request-bound Prisma client or its underlying pool must never be stored in module-global state.
- React `cache()` may memoize the client only within the current Server Component render/request, as documented by OpenNext.
- Static/SSG access must use `getCloudflareContext({ async: true })`; it must not accidentally capture build-time bindings when request-time values are required.
- The Hyperdrive pool is shared infrastructure. The Worker-side `pg` pool/client must be configured for one-use request lifecycle (OpenNext's documented example uses `maxUses: 1`).
- Define and implement an explicit cleanup strategy consistent with the selected adapter and request lifecycle. Prisma's Worker guide demonstrates `ctx.waitUntil(prisma.$disconnect())`; OpenNext's per-request examples use request-scoped clients and do not put them in a global singleton. Do not disconnect before all awaited transaction/query work has completed.
- All callers, including API routes, server components, server actions, NextAuth callbacks, and shared services, must resolve the correct runtime client. A partial conversion that leaves Worker code silently using the Vercel singleton is not acceptable.
- Transaction clients must be passed through nested service calls. Never start a nested transaction accidentally or break advisory-lock connection affinity.

## Next.js 15 build constraint

The OpenNext guide documents that the Prisma 7 `prisma-client` generator's WASM output requires Turbopack on Next.js 15; webpack fails to parse the generated WASM module. Therefore, do not switch the current application to that generator until the build pipeline is intentionally changed and both Vercel and Cloudflare build paths are reviewed. The `prisma-client-js` path is the selected initial compatibility route for this repository.

## Required source migration before enabling Cloudflare database access

1. Upgrade Prisma 5 to Prisma 7 in a controlled migration; Prisma 6 is not a deployment target.
2. Add the Prisma PostgreSQL adapter and supported `pg` driver.
3. Introduce a typed runtime-aware DB provider without breaking the Vercel singleton.
4. Convert all database call sites so each request uses the request-scoped Worker client on Cloudflare.
5. Migrate auth, transaction-sensitive services, API routes, pages, metadata, and background tasks as complete call graphs.
6. Preserve wallet/ledger atomicity, mission rewards, VIP/leaderboard rewards, streak Serializable retries, payment settlement, and brute-force advisory locks.
7. Only after the source migration is complete and reviewed, request authorization for build/test/typecheck and isolated Cloudflare preview. Do not deploy or cut over production as part of this work.

## References

- OpenNext database and Prisma compatibility guide: https://opennext.js.org/cloudflare/howtos/db
- Prisma ORM 7 Cloudflare Workers guide: https://www.prisma.io/docs/orm/v7/prisma-client/deployment/edge/deploy-to-cloudflare
- Prisma ORM 7 generator reference: https://www.prisma.io/docs/orm/v7/prisma-schema/overview/generators
- Cloudflare Hyperdrive PostgreSQL driver requirements: https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/
- OpenNext bindings and request/static context: https://opennext.js.org/cloudflare/bindings


## Additional upgrade gate: ESM configuration (2027-01-02)

Prisma ORM 7.10.1 is ESM-first. Its upgrade guide requires `"type": "module"` in the package manifest. Ellaria's current `next.config.js` and `postcss.config.js` are CommonJS, while `scripts/deploy-migrations.cjs` is explicitly CommonJS and can remain so.

Therefore the package upgrade must not be performed independently. First convert and verify the Next.js/PostCSS config formats supported by the pinned Next.js 15.5.31 toolchain, audit other CommonJS `.js` files, then update the coordinated Prisma package set. The TypeScript config already uses `module: "esnext"` and `moduleResolution: "bundler"`.

The exact Prisma package target identified at this checkpoint is 7.10.1 for `prisma`, `@prisma/client`, and `@prisma/adapter-pg`. The `pg` version must be pinned at or above Hyperdrive's documented 8.16.3 minimum. No dependencies or module semantics have been changed in this commit.


## Source implementation checkpoint (2027-01-02)

- The Prisma 7 ESM/package migration is committed.
- The Vercel Node singleton uses a bounded pg adapter pool.
- `withCloudflarePrisma(operation)` now creates a request-scoped Prisma client from OpenNext's Hyperdrive binding and schedules cleanup with the request context.
- This factory is groundwork only. No existing API route, auth handler, page, metadata function, or server action has been switched to it. The global Vercel singleton remains active for legacy imports.
- Build/test/typecheck/preview/deploy and database migrations remain intentionally unrun.


## Runtime migration update (2027-01-02)

The earlier source checkpoint above is superseded by subsequent implementation commits:

- Prisma 7.10.1, `@prisma/adapter-pg`, and `pg` are now committed with ESM config and Prisma Config.
- Vercel keeps its bounded Node adapter singleton; Cloudflare uses `withRuntimePrisma` with a per-request Hyperdrive client.
- The request-scoped provider is wired into the API route slices and all 15 DB-backed server-rendered modules identified by the audit.
- Auth, wallet, transaction-sensitive services, notification preferences, rate-limit REST, storage abstraction, chapter watermark, and direct-message media paths have received runtime-specific implementations.
- Worker storage remains non-operational until the `ELLARIA_BUCKET` binding and R2 credentials are explicitly approved and configured. No binding or secret has been changed.
- No build, install, lockfile generation, typecheck, test, preview, deployment, or database migration has been run. The source migration still requires a fresh content-level audit and an authorized verification stage.
