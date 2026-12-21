# Ellaria — Netlify migration checklist

This repository is configured to build on Netlify with the Next.js runtime plugin.

## Current deployment arrangement

- Production site: https://ellaria.netlify.app
- Pull request preview: https://deploy-preview-38--ellaria.netlify.app
- The Netlify build command intentionally runs `prisma generate && next build`.
- Do not put `prisma migrate deploy` back into the build command until the database migration history has been reviewed and safely baselined.

## Required Netlify environment variables

Set these in **Site configuration → Environment variables**. Do not commit real values to Git.

### Required for core application

| Variable | Value / purpose |
| --- | --- |
| `DATABASE_URL` | Neon PostgreSQL pooled connection string for the existing Ellaria database. |
| `DIRECT_URL` | Neon PostgreSQL direct (non-pooled) connection string for the same database. |
| `NEXTAUTH_SECRET` | Long, random secret used by NextAuth. Generate a new value; do not reuse a public example. |
| `NEXTAUTH_URL` | Production: `https://ellaria.netlify.app`. For deploy previews, configure the preview context separately. |
| `NEXT_PUBLIC_APP_URL` | Production: `https://ellaria.netlify.app`. Set the preview URL for deploy-preview context if preview testing needs it. |
| `STORAGE_PROVIDER` | Set to `r2` or `b2` on Netlify. Never use `local` for deployed user uploads. |

### Required for R2 storage (if STORAGE_PROVIDER=r2)

- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET_NAME`
- `R2_PUBLIC_URL`

If using Backblaze instead, set `STORAGE_PROVIDER=b2` and configure `B2_ENDPOINT`, `B2_REGION`, `B2_KEY_ID`, `B2_APPLICATION_KEY`, and `B2_BUCKET_NAME`.

### Feature integrations

- `ABLY_API_KEY` — realtime chat/presence.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` — avatar, cover, and post media flows that use Cloudinary.
- `CRON_SECRET` — protects scheduled cron endpoints. Requests must send `Authorization: Bearer <CRON_SECRET>`.
- `FOUNDER_SETUP_SECRET` — only if the one-time founder setup endpoint is being used.

Payment-provider credentials are only needed when enabling the corresponding payment integration. Keep unused providers unset.

## Safe database migration order

**Do not run a database migration against the live Neon database yet.**

The current repository branch does not contain a tracked `prisma/migrations/` history. The live database has previously contained tables and indexes that were created outside a clean Prisma migration sequence. Running `prisma migrate deploy` without first reconciling that history can fail or leave the database in a misleading state.

Before enabling migrations:

1. Confirm `DATABASE_URL` and `DIRECT_URL` both point to the existing Ellaria Neon database (pooled URL for runtime, direct URL for migration tooling).
2. Take a Neon database backup/branch.
3. Compare the existing live schema with `prisma/schema.prisma`.
4. Create and review a baseline migration that describes the existing schema without blindly recreating existing tables.
5. Verify the baseline on a disposable Neon branch.
6. Only then use `prisma migrate deploy` as a deliberate release step.

Never use `prisma migrate reset`, `db push --force-reset`, or SQL that drops existing tables to solve migration-history errors.

## Verification after environment setup

1. Trigger a new deploy preview and confirm the build is ready.
2. Verify the production domain and preview domain load.
3. Test registration/login and session persistence.
4. Test database-backed profile, series, reader progress, and coin balance.
5. Test avatar/cover upload to the configured remote storage.
6. Test direct messages, group messages, and Ably presence.
7. Test cron authentication with an invalid secret (must return 401).

A green build only confirms compilation and deployment. It does not prove that database, authentication, storage, realtime, or payment integrations are configured.
