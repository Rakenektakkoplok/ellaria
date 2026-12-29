interface AccessJwk extends JsonWebKey { kid?: string }
interface AccessClaims { aud?: string | string[]; email?: string; exp?: number; nbf?: number; iss?: string }
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean }>
}
interface D1Database { prepare(query: string): D1PreparedStatement }
interface Env {
  CF_ACCESS_TEAM_DOMAIN?: string
  CF_ACCESS_AUD?: string
  CLOUD_DASHBOARD_ALLOWED_EMAIL?: string
  CLOUD_WORKSPACE_ID?: string
  CLOUD_DB?: D1Database
}
interface DeploymentRow {
  id: string; project_id: string; project_name: string; project_slug: string
  deployment_number: number; environment: 'preview' | 'production'; status: string
  source_branch: string; source_commit: string; source_message: string | null
  artifact_sha256: string | null; created_by: string; created_at: string
  ready_at: string | null; finished_at: string | null
  failure_code: string | null; failure_summary: string | null
}
interface EventRow { id: string; event_type: string; message: string; created_at: string }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  },
})
function decode(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}
function decodeJson<T>(value: string): T { return JSON.parse(new TextDecoder().decode(decode(value))) as T }
async function authorize(request: Request, env: Env): Promise<boolean> {
  const team = env.CF_ACCESS_TEAM_DOMAIN?.trim().replace(/^https?:\\/\\//, '').replace(/\\/$/, '')
  const audience = env.CF_ACCESS_AUD?.trim()
  const allowed = env.CLOUD_DASHBOARD_ALLOWED_EMAIL?.trim().toLowerCase()
  const token = request.headers.get('cf-access-jwt-assertion')
  if (!team || !audience || !allowed || !token) return false
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return false
    const header = decodeJson<{ alg?: string; kid?: string }>(parts[0])
    const claims = decodeJson<AccessClaims>(parts[1])
    const issuer = `https://${team}`
    const now = Math.floor(Date.now() / 1000)
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
    if (header.alg !== 'RS256' || !header.kid || claims.iss !== issuer ||
      !aud.includes(audience) || !claims.exp || claims.exp <= now ||
      (claims.nbf && claims.nbf > now) || claims.email?.trim().toLowerCase() !== allowed) return false
    const response = await fetch(`${issuer}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(5000) })
    if (!response.ok) return false
    const certs = await response.json() as { keys?: AccessJwk[] }
    const jwk = certs.keys?.find((key) => key.kid === header.kid)
    if (!jwk) return false
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
    return crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, key, decode(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`))
  } catch { return false }
}
export const onRequestGet = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context
  if (!await authorize(request, env)) return json({ success: false, error: 'ACCESS_DENIED' }, 403)
  if (!env.CLOUD_DB || !env.CLOUD_WORKSPACE_ID) return json({ success: false, error: 'CLOUD_STORAGE_NOT_CONFIGURED' }, 503)
  const url = new URL(request.url)
  const projectId = url.searchParams.get('project_id')?.trim()
  const status = url.searchParams.get('status')?.trim()
  const allowedStatuses = ['queued', 'building', 'build_failed', 'ready', 'deploying', 'active', 'deploy_failed', 'cancelled']
  if (projectId && (projectId.length > 80 || !/^[a-zA-Z0-9_-]+$/.test(projectId))) return json({ success: false, error: 'INVALID_PROJECT_ID' }, 400)
  if (status && !allowedStatuses.includes(status)) return json({ success: false, error: 'INVALID_STATUS' }, 400)
  try {
    const clauses = ['p.workspace_id = ?', 'p.deleted_at IS NULL']
    const values: unknown[] = [env.CLOUD_WORKSPACE_ID]
    if (projectId) { clauses.push('d.project_id = ?'); values.push(projectId) }
    if (status) { clauses.push('d.status = ?'); values.push(status) }
    const rows = await env.CLOUD_DB.prepare(
      `SELECT d.id, d.project_id, p.name AS project_name, p.slug AS project_slug,
        d.deployment_number, d.environment, d.status, d.source_branch, d.source_commit,
        d.source_message, d.artifact_sha256, d.created_by, d.created_at, d.ready_at,
        d.finished_at, d.failure_code, d.failure_summary
       FROM deployments d JOIN projects p ON p.id = d.project_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY d.created_at DESC LIMIT 50`,
    ).bind(...values).all<DeploymentRow>()
    const deployments = await Promise.all((rows.results ?? []).map(async (deployment) => {
      const events = await env.CLOUD_DB!.prepare(
        `SELECT id, event_type, message, created_at FROM deployment_events
         WHERE deployment_id = ? ORDER BY created_at DESC LIMIT 8`,
      ).bind(deployment.id).all<EventRow>()
      return { ...deployment, events: (events.results ?? []).reverse() }
    }))
    return json({ success: true, deployments, count: deployments.length })
  } catch {
    return json({ success: false, error: 'DEPLOYMENTS_QUERY_FAILED' }, 500)
  }
}
