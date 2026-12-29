# Ellaria Cloud Dashboard

Standalone Cloudflare Pages dashboard. It is intentionally separate from the Ellaria Next.js application so the control plane can remain available while the application runtime is being migrated.

## Pages configuration

- Root directory: `cloud-dashboard`
- Build command: none (static HTML)
- Build output directory: `public`
- Functions directory: `functions`
- Wrangler config: `wrangler.toml`

## Required Pages environment bindings

Set these as server-side environment variables. Never place API tokens in HTML, JavaScript, or Git:

- `CF_ACCESS_TEAM_DOMAIN`: Cloudflare Access team hostname, e.g. `team-name.cloudflareaccess.com` (hostname only).
- `CF_ACCESS_AUD`: Access application's AUD tag.
- `CLOUD_DASHBOARD_ALLOWED_EMAIL`: the one account email allowed to use this dashboard.
- `CLOUDFLARE_API_TOKEN`: scoped API token for read-only account inventory.
- `CLOUDFLARE_ACCOUNT_ID`: Cloudflare account ID.

The API function validates the Cloudflare Access JWT signature, issuer, audience, expiry, and exact allowed email before calling the Cloudflare API.

Recommended token permissions for the initial overview:
- Account / Workers Scripts: Read
- Account / Pages: Read
- Account / R2 Storage: Read
- Account / Hyperdrive: Read

R2 may return Cloudflare error 10042 until R2 is enabled. This is shown as not configured, not treated as an application failure.

## Current scope

The Overview page reads live counts for Workers, Pages, R2 buckets, and Hyperdrive. Deploy, DNS, environment-variable mutation, and Production actions are intentionally not implemented in this stage.

## Projects API (Stage 2 foundation)

The Pages Function at `/api/projects` provides:
- `GET` — list up to 100 non-deleted projects in the configured workspace.
- `POST` — create a project with a validated name and URL-safe slug.

Both handlers independently verify the Cloudflare Access JWT signature, issuer, audience, expiry, and the single allowed email. The create handler also checks the browser Origin and requires JSON. Responses are private/no-store and never expose environment-variable values.

Additional server-side bindings required before the endpoint can read or create projects:
- `CLOUD_DB`: D1 database binding pointing only to the dedicated Ellaria Cloud control-plane database.
- `CLOUD_WORKSPACE_ID`: set to `workspace_personal` after migration `0001_cloud_control_plane.sql` seeds the initial Personal workspace.

Until both bindings and the dedicated database exist, the endpoint returns HTTP 503. This is intentional: it does not silently fall back to Ellaria's Neon Production database. The D1 migration is documented in `DATA_MODEL.md` and has not been executed.

## GitHub webhook foundation

The Pages Function `POST /api/github/webhook` verifies the raw request body against GitHub's `X-Hub-Signature-256` HMAC-SHA256 header before parsing it. It requires a UUID delivery ID, limits payload size, records delivery IDs in a dedicated ledger, and treats duplicate deliveries idempotently. Installation create/update and delete events synchronize installation references for the configured workspace. Push events for connected repositories create immutable deployment queue records with the selected production branch; other branches are recorded as preview deployments. This queue does not execute builds or deploy application code yet. It does not store GitHub access tokens or private keys.

Required server-only bindings:
- `GITHUB_WEBHOOK_SECRET`: webhook secret configured in the GitHub App settings.
- `CLOUD_DB`: dedicated Ellaria Cloud D1 binding.
- `CLOUD_WORKSPACE_ID`: `workspace_personal` after migration 0001.

Apply migration `0002_github_webhook_deliveries.sql` after migration 0001. Configure the GitHub App webhook URL as `https://<Cloud-dashboard-host>/api/github/webhook`, content type JSON, and subscribe to Installation and Push events.

The read-only `/api/deployments` endpoint lists the latest 50 deployment records for the authorized workspace, with optional project/status filters and event timelines. The Deployments dashboard presents branch, commit, environment, state, and queue events. It never presents a queued record as a live deployment.\n\nThe repository API at `/api/github/repositories` lists workspace installations and repositories available to a selected installation. It exchanges short-lived installation tokens server-side, verifies the selected repository against GitHub before connecting it to a project, and never returns tokens to the browser. The Projects page includes repository and production-branch pickers. Connecting a repository records the source and selected production branch. A signed push webhook creates a queued deployment record. The queue is observable in the Deployments dashboard, but no build runner, artifact storage, or runtime deployment is enabled yet.\n\nAdditional server-only bindings for repository listing and connection:\n- `GITHUB_APP_ID`: numeric GitHub App ID.\n- `GITHUB_APP_PRIVATE_KEY`: GitHub App PEM private key (`PRIVATE KEY` PKCS#8 or `RSA PRIVATE KEY` PKCS#1); keep it only in Pages secrets.\n\nThe webhook installation record must exist in the Cloud workspace before its repositories can be listed. The GitHub App must have repository metadata read permission and be installed on the target account or organization. Failed webhook deliveries are retryable; duplicate deliveries already processing are acknowledged without double application. Installation suspension does not delete repository links; installation deletion removes the installation record and its dependent repository links. Never place an App private key or installation token in browser code or the repository.
