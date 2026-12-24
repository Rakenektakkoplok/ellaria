# Ellaria Database Backup

Workflow: `.github/workflows/database-backup.yml`

## Required GitHub Actions secrets

Configure these in the repository's **Settings → Secrets and variables → Actions**:

- `DIRECT_URL`: the direct production Neon/PostgreSQL connection URL. The backup uses the direct connection rather than the pooled application URL.
- `BACKUP_ENCRYPTION_KEY`: a randomly generated passphrase of at least 32 characters. Keep a secure copy outside GitHub. Without this key, an encrypted backup cannot be restored.

Never commit either value or paste it into chat, issues, or logs.

## Schedule and retention

- Runs daily at 02:30 WIB (19:30 UTC).
- Can also be started manually from Actions → Ellaria Encrypted Database Backup → Run workflow.
- Encrypted artifacts are retained for 30 days.
- The workflow backs up PostgreSQL data. It does not back up uploaded media in object storage.

## Restore procedure

Restore into a separate, empty test database first. Download the encrypted artifact from the GitHub Actions run, then use the same encryption key:

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
  -in ellaria.dump.enc \
  -out ellaria.dump \
  -pass env:BACKUP_ENCRYPTION_KEY

pg_restore --no-owner --no-acl \
  --dbname="$RESTORE_DATABASE_URL" ellaria.dump
```

Set `BACKUP_ENCRYPTION_KEY` and `RESTORE_DATABASE_URL` in your local shell before running the commands. Never restore over production as a test.

A backup is only considered verified after a successful restore test.
