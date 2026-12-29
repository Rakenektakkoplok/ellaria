# Ellaria Cloud — Build Engine

## First isolated builder

The first builder is an **opt-in GitHub Actions workflow** at `.github/workflows/ellaria-cloud-build.yml`. It runs on a fresh GitHub-hosted runner and checks out the requested ref with read-only repository permissions. It is deliberately separate from the Pages control-plane Worker.

This is a bootstrap execution adapter, not yet an Ellaria-owned compute fleet. It avoids running repository code in the control plane and avoids requiring Cloudflare Workers Paid Sandbox at this stage. Cloudflare's current Sandbox documentation states that the Sandbox product is available on Workers Paid; therefore it is not assumed to be part of the initial free-tier design. See https://developers.cloudflare.com/sandbox/.

## Supported first pass

- Node.js 22 projects.
- Explicit install command, build command, project root, and output directory.
- Manual `workflow_dispatch` only. No automatic Production build or promotion.
- Fresh runner, 30-minute job ceiling, 20-minute command ceiling.
- Build process receives a small environment allowlist; GitHub credentials and deployment secrets are not passed to it.
- Checkout does not persist Git credentials.
- Output is checked for path traversal, symlinks, empty output, more than 5,000 files, or more than 500 MiB.
- A manifest records deployment ID, source commit, output digest, file count, and size.
- Artifact is retained by GitHub Actions for three days as a temporary handoff.

## Security boundary

Repository build commands are arbitrary code. They run only in the ephemeral hosted runner, never in the Pages control-plane process. The workflow grants `contents: read` only. It does not receive Neon, Vercel, Cloudflare API, R2, payment, or Production secrets. Do not add such secrets to the build job.

The builder currently uploads a temporary GitHub Actions artifact. The control plane does not yet dispatch jobs, retrieve artifacts, or write build status back to D1. Those integrations require:
1. GitHub App permission to dispatch workflows on connected repositories, with least privilege and explicit re-consent.
2. A durable build-run ID and status callback/lookup.
3. R2 artifact storage with lifecycle and access policy.
4. A separate runtime adapter and health checks before any deployment can become active.

## Manual test

From the repository's Actions tab, select **Ellaria Cloud Build**, choose a branch/ref, and provide a deployment ID plus build settings. For a static Vite project, typical values are:
- root: `. ` (or the repository subdirectory)
- install: `npm ci`
- build: `npm run build`
- output: `dist`

For a static Next.js export, the project must be configured to export static output and the output directory must match its actual export directory (commonly `out`). A normal server-rendered `.next` build is not automatically a static site and needs a compatible runtime adapter.

Manual workflow testing is not a Production deployment. Do not run it until the connected repository includes this workflow and its build configuration is ready.
