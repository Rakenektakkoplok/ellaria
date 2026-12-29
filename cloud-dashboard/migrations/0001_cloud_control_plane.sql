-- Ellaria Cloud control-plane metadata schema.
-- Apply only to a dedicated Cloudflare D1 database after it has been provisioned.
-- Never apply this schema to Ellaria's existing Neon/Production database.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  framework TEXT,
  root_directory TEXT NOT NULL DEFAULT '/',
  build_command TEXT,
  output_directory TEXT,
  install_command TEXT,
  production_branch TEXT NOT NULL DEFAULT 'main',
  repository_full_name TEXT,
  repository_id TEXT,
  provider TEXT NOT NULL DEFAULT 'cloudflare',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  UNIQUE (workspace_id, slug)
);

CREATE INDEX IF NOT EXISTS projects_workspace_updated
  ON projects(workspace_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS github_installations (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  installation_id TEXT NOT NULL UNIQUE,
  account_login TEXT NOT NULL,
  account_type TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS project_repositories (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL UNIQUE,
  installation_id TEXT NOT NULL,
  repository_id TEXT NOT NULL,
  repository_full_name TEXT NOT NULL,
  default_branch TEXT NOT NULL DEFAULT 'main',
  connected_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (installation_id) REFERENCES github_installations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS deployments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  deployment_number INTEGER NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('preview', 'production')),
  status TEXT NOT NULL CHECK (status IN (
    'queued', 'building', 'build_failed', 'ready', 'deploying',
    'active', 'deploy_failed', 'cancelled'
  )),
  source_branch TEXT NOT NULL,
  source_commit TEXT NOT NULL,
  source_message TEXT,
  artifact_key TEXT,
  artifact_sha256 TEXT,
  runtime_provider TEXT,
  runtime_deployment_id TEXT,
  is_current INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1)),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ready_at TEXT,
  activated_at TEXT,
  finished_at TEXT,
  failure_code TEXT,
  failure_summary TEXT,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  UNIQUE (project_id, deployment_number)
);

CREATE INDEX IF NOT EXISTS deployments_project_created
  ON deployments(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS deployments_project_environment_current
  ON deployments(project_id, environment, is_current);

CREATE TABLE IF NOT EXISTS deployment_events (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  message TEXT NOT NULL,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (deployment_id) REFERENCES deployments(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS deployment_events_timeline
  ON deployment_events(deployment_id, created_at ASC);

CREATE TABLE IF NOT EXISTS project_domains (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  hostname TEXT NOT NULL UNIQUE COLLATE NOCASE,
  verification_token TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'failed')),
  dns_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (dns_status IN ('pending', 'valid', 'invalid')),
  tls_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (tls_status IN ('pending', 'provisioning', 'active', 'failed')),
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS project_domains_project
  ON project_domains(project_id);

CREATE TABLE IF NOT EXISTS project_environment_variables (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('preview', 'production')),
  variable_name TEXT NOT NULL,
  encrypted_value TEXT NOT NULL,
  encryption_key_version TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  UNIQUE (project_id, environment, variable_name)
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  request_id TEXT,
  ip_hash TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS audit_events_workspace_timeline
  ON audit_events(workspace_id, created_at DESC);

-- Stable first workspace ID for the initial private Ellaria Cloud account.
-- Configure CLOUD_WORKSPACE_ID=workspace_personal after this migration is applied.
INSERT OR IGNORE INTO workspaces (id, name, slug)
VALUES ('workspace_personal', 'Personal workspace', 'personal');
