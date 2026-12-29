# Ellaria Cloud control-plane data model

The first metadata store is designed for a dedicated Cloudflare D1 database. It is separate from Ellaria's existing Neon database and contains no reader, account, payment, or comic content.

## Schema

Apply `migrations/0001_cloud_control_plane.sql` only after provisioning a dedicated D1 database and adding its binding to the Pages/Worker runtime. Do not point it at the existing Ellaria Production database.

The schema stores:
- Workspaces and projects
- GitHub App installation references and connected repositories
- Immutable deployment records and append-only deployment events
- Custom hostnames with independent ownership, DNS, and TLS states
- Encrypted environment-variable values with a key-version marker
- Audit events for sensitive control-plane operations

## Secret handling

Environment-variable values must be encrypted before persistence using an authenticated encryption scheme and a key held only as a server-side secret binding. The browser must never receive ciphertext or plaintext after creation. Logs must redact values and common credential formats. The schema intentionally stores ciphertext, not plaintext.

GitHub installation access tokens and private keys must not be stored in these tables. Use a dedicated secret store or encrypted secret binding with short-lived token exchange. Persist only installation identifiers and repository metadata.

## Deployment invariants

- A deployment is immutable after its artifact digest is recorded.
- Deployment numbers are unique within a project.
- Preview and Production are separate environments.
- Only a healthy deployment may become current.
- The active deployment pointer must be switched transactionally after health checks pass.
- Rollback points to a prior healthy artifact; it does not rebuild source.
- Domain verification, DNS validity, and TLS activation are separate states.
- Every sensitive state transition must append an audit event.

## Provisioning (not yet executed)

After the D1 database is created and a new, separate runtime is approved:

1. Add the D1 binding named `CLOUD_DB` to the new Ellaria Cloud runtime only.
2. Configure the migration directory as `migrations`.
3. Run the migration against that dedicated database.
4. Verify the tables and indexes before enabling any write API.

No D1 database has been created and no migration has been executed as part of this change.
