interface Env {
  CLOUD_DB?: D1Database
  CLOUD_WORKSPACE_ID?: string
  GITHUB_WEBHOOK_SECRET?: string
}
interface D1Database { prepare(query: string): D1PreparedStatement }
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean }>
}
interface GitHubInstallation {
  id?: number
  account?: { login?: string; type?: string }
}
interface GitHubPayload {
  action?: string
  installation?: GitHubInstallation
  repository?: { id?: number }
  ref?: string
  after?: string
  head_commit?: { message?: string }
  sender?: { login?: string }
}
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  },
})
function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
function equalHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let mismatch = 0
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return mismatch === 0
}
async function hmac(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  )
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))
}
async function sha256(body: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body)))
}
function safeText(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim().slice(0, max)
    : null
}
export const onRequestPost = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context
  const secret = env.GITHUB_WEBHOOK_SECRET
  if (!env.CLOUD_DB || !env.CLOUD_WORKSPACE_ID || !secret) {
    return json({ success: false, error: 'GITHUB_WEBHOOK_NOT_CONFIGURED' }, 503)
  }
  const signature = request.headers.get('x-hub-signature-256') || ''
  const deliveryId = request.headers.get('x-github-delivery') || ''
  const eventName = request.headers.get('x-github-event') || ''
  if (!/^sha256=[a-f0-9]{64}$/i.test(signature) ||
      !/^[0-9a-f-]{36}$/i.test(deliveryId) ||
      !/^[a-z_]{1,40}$/.test(eventName)) {
    return json({ success: false, error: 'INVALID_GITHUB_HEADERS' }, 400)
  }

  const raw = await request.text()
  if (raw.length > 1_000_000) return json({ success: false, error: 'PAYLOAD_TOO_LARGE' }, 413)
  const expected = await hmac(secret, raw)
  if (!equalHex(signature.slice(7).toLowerCase(), expected)) {
    return json({ success: false, error: 'INVALID_SIGNATURE' }, 401)
  }

  let payload: GitHubPayload
  try {
    payload = JSON.parse(raw) as GitHubPayload
  } catch {
    return json({ success: false, error: 'INVALID_JSON' }, 400)
  }
  const action = safeText(payload.action, 80)
  const installationId = Number.isSafeInteger(payload.installation?.id)
    ? String(payload.installation?.id)
    : null
  const accountLogin = safeText(payload.installation?.account?.login, 100)
  const accountType = safeText(payload.installation?.account?.type, 40)
  const digest = await sha256(raw)

  try {
    const inserted = await env.CLOUD_DB.prepare(
      `INSERT OR IGNORE INTO github_webhook_deliveries
       (delivery_id, event_name, action, installation_id, payload_sha256, processing_status)
       VALUES (?, ?, ?, ?, ?, 'processing')`,
    ).bind(deliveryId, eventName, action, installationId, digest).run()

    if (!inserted.success) return json({ success: false, error: 'DELIVERY_RECORD_FAILED' }, 500)
    if ((inserted.meta?.changes ?? 0) === 0) {
      const prior = await env.CLOUD_DB.prepare(
        'SELECT processing_status FROM github_webhook_deliveries WHERE delivery_id = ? LIMIT 1',
      ).bind(deliveryId).first<{ processing_status: string }>()
      if (prior?.processing_status === 'failed') {
        const retry = await env.CLOUD_DB.prepare(
          `UPDATE github_webhook_deliveries SET processing_status = 'processing'
           WHERE delivery_id = ? AND processing_status = 'failed'`,
        ).bind(deliveryId).run()
        if ((retry.meta?.changes ?? 0) === 0) {
          return json({ success: true, duplicate: true, processing: true, delivery_id: deliveryId })
        }
      } else {
        return json({
          success: true,
          duplicate: true,
          processing: prior?.processing_status === 'processing',
          delivery_id: deliveryId,
        })
      }
    }

    let finalStatus: 'processed' | 'ignored' = 'ignored'
    if (eventName === 'installation' && installationId) {
      if ((action === 'created' || action === 'new_permissions_accepted') && accountLogin && accountType) {
        await env.CLOUD_DB.prepare(
          `INSERT INTO github_installations
           (id, workspace_id, installation_id, account_login, account_type)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(installation_id) DO UPDATE SET
             workspace_id = excluded.workspace_id,
             account_login = excluded.account_login,
             account_type = excluded.account_type`,
        ).bind(crypto.randomUUID(), env.CLOUD_WORKSPACE_ID, installationId, accountLogin, accountType).run()
        finalStatus = 'processed'
      } else if (action === 'deleted') {
        await env.CLOUD_DB.prepare(
          'DELETE FROM github_installations WHERE installation_id = ? AND workspace_id = ?',
        ).bind(installationId, env.CLOUD_WORKSPACE_ID).run()
        finalStatus = 'processed'
      }
      // A suspension is temporary: keep the installation and repository links.
    }

    if (eventName === 'push' && installationId) {
      const repositoryId = Number.isSafeInteger(payload.repository?.id)
        ? String(payload.repository?.id)
        : null
      const branch = typeof payload.ref === 'string' && payload.ref.startsWith('refs/heads/')
        ? safeText(payload.ref.slice('refs/heads/'.length), 255)
        : null
      const commit = typeof payload.after === 'string' && /^[a-f0-9]{40,64}$/i.test(payload.after) &&
        !/^0+$/.test(payload.after) ? payload.after.toLowerCase() : null

      if (repositoryId && branch && commit) {
        const installation = await env.CLOUD_DB.prepare(
          `SELECT id FROM github_installations
           WHERE installation_id = ? AND workspace_id = ? LIMIT 1`,
        ).bind(installationId, env.CLOUD_WORKSPACE_ID).first<{ id: string }>()

        if (installation) {
          const linkedProjects = await env.CLOUD_DB.prepare(
            `SELECT p.id, p.production_branch
             FROM project_repositories pr
             JOIN projects p ON p.id = pr.project_id
             WHERE pr.repository_id = ? AND pr.installation_id = ?
               AND p.deleted_at IS NULL`,
          ).bind(repositoryId, installation.id).all<{ id: string; production_branch: string }>()

          const message = safeText(payload.head_commit?.message, 500)
          const actor = `github:${safeText(payload.sender?.login, 80) || 'webhook'}`
          for (const project of linkedProjects.results ?? []) {
            let deployment = await env.CLOUD_DB.prepare(
              `SELECT id FROM deployments
               WHERE project_id = ? AND source_branch = ? AND source_commit = ?
                 AND created_by LIKE 'github:%'
               ORDER BY created_at DESC LIMIT 1`,
            ).bind(project.id, branch, commit).first<{ id: string }>()

            if (!deployment) {
              const deploymentId = crypto.randomUUID()
              const insertedDeployment = await env.CLOUD_DB.prepare(
                `INSERT INTO deployments
                 (id, project_id, deployment_number, environment, status, source_branch,
                  source_commit, source_message, created_by)
                 VALUES (?, ?, (SELECT COALESCE(MAX(deployment_number), 0) + 1
                   FROM deployments WHERE project_id = ?),
                   CASE WHEN ? = ? THEN 'production' ELSE 'preview' END,
                   'queued', ?, ?, ?, ?)`,
              ).bind(
                deploymentId, project.id, project.id, branch, project.production_branch,
                branch, commit, message, actor,
              ).run()
              if (!insertedDeployment.success) throw new Error('DEPLOYMENT_QUEUE_FAILED')
              deployment = { id: deploymentId }
            }

            const event = await env.CLOUD_DB.prepare(
              `INSERT OR IGNORE INTO deployment_events
               (id, deployment_id, event_type, message, metadata_json)
               VALUES (?, ?, 'queued', ?, ?)`,
            ).bind(
              `${deliveryId}:${project.id}`,
              deployment.id,
              'GitHub push received. Build runner is not enabled yet.',
              JSON.stringify({ provider: 'github', repository_id: repositoryId, branch, commit }),
            ).run()
            if (!event.success) throw new Error('DEPLOYMENT_EVENT_SAVE_FAILED')
            finalStatus = 'processed'
          }
        }
      }
    }

    await env.CLOUD_DB.prepare(
      `UPDATE github_webhook_deliveries SET processing_status = ?
       WHERE delivery_id = ?`,
    ).bind(finalStatus, deliveryId).run()

    return json({ success: true, accepted: true, event: eventName, action, delivery_id: deliveryId })
  } catch {
    try {
      await env.CLOUD_DB.prepare(
        `UPDATE github_webhook_deliveries SET processing_status = 'failed'
         WHERE delivery_id = ?`,
      ).bind(deliveryId).run()
    } catch { /* Keep the response generic; do not leak D1 details. */ }
    return json({ success: false, error: 'WEBHOOK_PROCESSING_FAILED' }, 500)
  }
}
