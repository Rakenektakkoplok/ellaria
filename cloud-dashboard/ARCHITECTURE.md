# Ellaria Cloud — Architecture and Delivery Plan

## Product boundary

Ellaria Cloud is a hosting control plane and deployment platform. It is not a registrar, a public DNS root operator, or a physical data center. The first release will own the product experience, project metadata, deployment orchestration, domain verification workflow, and provider adapters while using established infrastructure providers for execution, DNS, certificates, and storage.

The control plane must remain separate from the runtime that executes customer applications.

## Core components

1. **Control plane** — Founder dashboard, project settings, deployment history, access policy, domain status, audit events.
2. **Source integration** — GitHub App/OAuth installation, repository and branch selection, webhook signature verification.
3. **Build orchestration** — queued build requests, isolated ephemeral build workers, bounded CPU/memory/time, immutable build artifacts.
4. **Artifact storage** — object storage for build outputs and logs; enable only after storage access, lifecycle, and cost controls are configured.\n5. **Queue visibility** — workspace-scoped deployment history and event timelines are available through the read-only Deployments API and dashboard. A queued record is not a completed build.
5. **Runtime adapters** — provider-neutral interface for deploying immutable artifacts and routing hostnames. Never execute untrusted project code inside the control plane.
6. **Domain service** — ownership verification, DNS instructions, hostname validation, TLS state, project-to-host mapping.
7. **Observability** — deployment events, build logs with secret redaction, health checks, usage and quota reporting.
8. **Persistence** — dedicated Ellaria Cloud metadata store. Do not couple Cloud control-plane tables to Ellaria reader/payment data or run migrations against the existing Production database as part of the initial build.

## Hosting strategy

The first runtime must be selected by compatibility tests, not by branding or assumptions about a free tier.

- Cloudflare Workers and Static Assets are a strong candidate for edge-native applications and static output.
- Workers for Platforms is the relevant Cloudflare product when the platform needs to manage customer-deployed Worker workloads.
- A Node.js/container runtime may be required for applications that depend on Node APIs, native modules, long-running processes, or unsupported framework behavior.
- Existing Next.js, Prisma, NextAuth, image processing, and real-time dependencies must be tested as a complete application before selecting a runtime.
- The existing Worker named `ellaria` is reserved and must not be repurposed or overwritten. New runtime/control-plane resources must have separate names and isolated bindings.

No provider's free tier should be described as unlimited or guaranteed to remain free. Build minutes, execution quotas, storage, bandwidth, and custom-domain features must be visible in the product.

## Domain model

A globally unique root domain must first be registered through an accredited registrar. Ellaria Cloud can own the domain-management interface and automate DNS records after the domain is delegated to a supported DNS provider; it cannot create a globally recognized root domain without registration and registry-level authority.

Initial domain workflow:

1. User adds a hostname to a project.
2. Ellaria creates a pending domain record and a random verification challenge.
3. User publishes the requested TXT/CNAME record at their DNS provider.
4. Ellaria verifies ownership and the expected target.
5. The domain adapter provisions or validates TLS and configures routing.
6. The hostname becomes active only after DNS and TLS checks pass.

Keep registrar, DNS, certificate, and routing providers behind interfaces so they can be replaced. Cloudflare for SaaS can be evaluated for customer custom hostnames and TLS; it is not a substitute for registering the root domain. Wildcard subdomains require control of the parent domain and appropriate DNS delegation.

## Deployment lifecycle

Use immutable deployment records and explicit states:

`queued → building → ready → deploying → active`

Failure states include `build_failed`, `deploy_failed`, and `cancelled`.

A deployment becomes active only after its artifact is available, runtime health checks pass, and the project routing pointer is switched. Rollback changes the active pointer to a previously healthy immutable deployment; it must not rebuild old source code.

Every state transition records actor, timestamp, deployment ID, source commit, artifact digest, and a redacted reason. Never log environment-variable values, access tokens, or private keys.

## Security requirements

- Founder-only control-plane access initially; enforce authorization in server handlers, not only in UI.
- Verify GitHub webhook signatures and replay protection.
- Use short-lived, narrowly scoped credentials for build and deployment jobs.
- Build untrusted repositories in isolated ephemeral workers with restricted network egress and resource limits.
- Encrypt environment variables at rest; reveal values only at creation time and never return them to the browser after saving.
- Redact secrets from build/runtime logs.
- Separate preview and production environments, projects, credentials, and routing.
- Require explicit confirmation for destructive actions and Production promotion.
- Maintain append-only audit events for domain, environment, access, deployment, and rollback changes.

## Delivery stages

1. **Infrastructure audit** — inventory existing resources, permissions, runtime constraints, quotas, and current deployment failures.
2. **Control plane** — finish secure dashboard, project metadata, settings, and audit foundations without enabling mutations.
3. **GitHub integration** — connect repositories, verify webhooks, select branches, and record source commits.
4. **Build/deployment engine** — isolated build jobs, artifact manifests, immutable deployment records, logs, and cancellation.
5. **Runtime and domains** — provision separate runtime resources, host routing, domain verification, TLS, and health checks.
6. **Validation** — test representative Ellaria routes and workflows, security boundaries, rollback, load behavior, and provider limits.
7. **Production migration** — only after a successful validation report and explicit approval; retain the existing Production deployment as rollback target until cutover is verified.

## Current verified constraints

- The existing Cloudflare account has one Worker named `ellaria`; it contains Durable Objects and is not to be modified.
- No Cloudflare Pages projects or Hyperdrive configurations were present during the latest read-only inventory.
- Cloudflare Access and R2 were not enabled during that inventory.
- The dashboard branch's GitHub Actions build and TypeScript check completed successfully for commit `130806372be1c9cc36ed3534aa1ba39ffdf73733`.
- A successful repository build does not prove that the application can run on a chosen edge/container runtime.
- Production Vercel, Neon, DNS, secrets, and existing Worker resources remain outside the scope of this development stage.
