# Ellaria Cloud

Ellaria Cloud is a separate control plane for managing Ellaria deployments from a mobile browser. It must not become part of the production request path for Ellaria.

## Goals
- Provide a mobile-friendly dashboard for projects, deployments, build logs, environment configuration status, and service health.
- Trigger builds and deployments through GitHub Actions and Cloudflare APIs.
- Keep all build and runtime work in cloud infrastructure; a phone is only a control client.
- Keep the existing Ellaria production deployment unchanged until a replacement has passed compatibility, data-safety, and rollback checks.
- Prefer free tiers, but display quotas and usage clearly. Never describe a free tier as unlimited or guarantee permanent free availability.

## Proposed architecture
- Dashboard UI: static app hosted on Cloudflare Pages.
- Control API: Cloudflare Worker, protected by authenticated sessions and server-side authorization.
- Build orchestration: GitHub Actions workflow; deployment credentials stored only as encrypted repository/environment secrets.
- Application runtime candidate: Cloudflare Workers using the OpenNext adapter, subject to a compatibility proof for the current Ellaria application.
- Database: keep the existing Neon PostgreSQL database during initial migration work.
- Object storage: evaluate Cloudflare R2 for media after checking current storage usage, access patterns, and migration/backup requirements.
- Source of truth: GitHub repository and protected deployment branches.

## Current Ellaria compatibility notes
The repository currently uses Next.js 15.5.31, Prisma 5.14.0, NextAuth 4, Ably, ioredis, and Sharp. The build script runs a custom migration deployment script, Prisma Client generation, and then next build.

These dependencies mean a Cloudflare Workers migration cannot be assumed to work without changes. In particular:
- Prisma's database connection/runtime strategy must be validated for the Workers runtime.
- Ably, Redis access, image processing, and Node.js API usage need compatibility checks.
- Database migrations must never run automatically as an uncontrolled side effect of every deployment. Migration execution needs an explicit, reviewed release step and a backup/rollback plan.
- Existing Neon data and the current Vercel production site must remain untouched during the proof of concept.

## Delivery phases
1. Inventory runtime APIs, dependencies, build scripts, environment variables, and storage integrations. Do not copy secret values into documentation.
2. Build a minimal protected dashboard shell and a read-only deployment/status view.
3. Add GitHub Actions build orchestration and Cloudflare deployment to a non-production test target.
4. Prove Next.js, Prisma, authentication, image handling, Ably, and Redis compatibility.
5. Run functional and load checks against test data, document quota behavior, and verify rollback.
6. Only after explicit approval, migrate production traffic.

## Safety and operational requirements
- Never expose Cloudflare API tokens, GitHub tokens, database URLs, or application secrets in browser code, logs, or committed files.
- Use least-privilege tokens and protected GitHub environments.
- Require confirmation for production deploys and destructive operations.
- Keep production deployment and database migration as separate operations.
- Provide deployment history, failure logs, health status, and a documented rollback path.
- Enforce quotas and alert before free-tier limits are reached.

## Non-goals for the first version
- Recreating every Vercel feature.
- Automatically migrating production.
- Replacing Neon or moving user data.
- Claiming unlimited deployments or guaranteed 24/7 availability on free infrastructure.