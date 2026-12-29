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
