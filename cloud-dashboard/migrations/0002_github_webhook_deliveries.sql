-- GitHub webhook delivery ledger for idempotent, replay-safe processing.
-- Apply only after migration 0001 to the dedicated Ellaria Cloud D1 database.

CREATE TABLE IF NOT EXISTS github_webhook_deliveries (
  delivery_id TEXT PRIMARY KEY,
  event_name TEXT NOT NULL,
  action TEXT,
  repository_id TEXT,
  installation_id TEXT,
  payload_sha256 TEXT NOT NULL,
  processing_status TEXT NOT NULL DEFAULT 'processed'
    CHECK (processing_status IN ('processed', 'ignored', 'failed')),
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS github_webhook_deliveries_received
  ON github_webhook_deliveries(received_at DESC);
