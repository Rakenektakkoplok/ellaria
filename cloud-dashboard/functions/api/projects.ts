interface AccessJwk extends JsonWebKey { kid?: string }
interface AccessClaims {
  aud?: string | string[]
  email?: string
  exp?: number
  nbf?: number
  iss?: string
}
interface Env {
  CF_ACCESS_TEAM_DOMAIN: string
  CF_ACCESS_AUD: string
  CLOUD_DASHBOARD_ALLOWED_EMAIL: string
  CLOUD_WORKSPACE_ID: string
  CLOUD_DB: D1Database
}
interface D1Database {
  prepare(query: string): D1PreparedStatement
}
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean }>
  first<T = Record<string, unknown>>(): Promise<T | null>
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>
}
interface ProjectRow {
  id: string
  name: string
  slug: string
  framework: string | null
  root_directory: string
  production_branch: string
  repository_full_name: string | null
  created_at: string
  updated_at: string
}

const response = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  },
})

function decode(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
  const binary = atob(padded)
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

function decodeJson<T>(value: string): T {
  return JSON.parse(new TextDecoder().decode(decode(value))) as T
}

async function authorize(request: Request, env: Env): Promise<string | null> {
  const team = env.CF_ACCESS_TEAM_DOMAIN?.trim().replace(/^https?:\/\//, '').replace(/\/$/, '')
  const audience = env.CF_ACCESS_AUD?.trim()
  const allowed = env.CLOUD_DASHBOARD_ALLOWED_EMAIL?.trim().toLowerCase()
  const token = request.headers.get('cf-access-jwt-assertion')
  if (!team || !audience || !allowed || !token) return null

  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const header = decodeJson<{ alg?: string; kid?: string }>(parts[0])
    const claims = decodeJson<AccessClaims>(parts[1])
    const issuer = `https://${team}`
    const now = Math.floor(Date.now() / 1000)
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
    const email = claims.email?.trim().toLowerCase()

    if (
      header.alg !== 'RS256' || !header.kid ||
      claims.iss !== issuer || !aud.includes(audience) ||
      !claims.exp || claims.exp <= now ||
      (claims.nbf && claims.nbf > now) ||
      !email || email !== allowed
    ) return null

    const certResponse = await fetch(`${issuer}/cdn-cgi/access/certs`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    })
    if (!certResponse.ok) return null
    const certs = await certResponse.json() as { keys?: AccessJwk[] }
    const jwk = certs.keys?.find((key) => key.kid === header.kid)
    if (!jwk) return null

    const key = await crypto.subtle.importKey(
      'jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'],
    )
    const valid = await crypto.subtle.verify(
      { name: 'RSASSA-PKCS1-v1_5' },
      key,
      decode(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    )
    return valid ? email : null
  } catch {
    return null
  }
}

function validSlug(value: string): boolean {
  return value.length >= 2 && value.length <= 48 &&
    /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(value)
}

function configured(env: Env): boolean {
  return Boolean(env.CLOUD_DB && env.CLOUD_WORKSPACE_ID)
}

export const onRequestGet = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context
  const actor = await authorize(request, env)
  if (!actor) return response({ success: false, error: 'ACCESS_DENIED' }, 403)
  if (!configured(env)) {
    return response({
      success: false,
      error: 'PROJECTS_STORAGE_NOT_CONFIGURED',
      message: 'Projects API menunggu database control plane khusus Ellaria Cloud.',
    }, 503)
  }

  try {
    const result = await env.CLOUD_DB.prepare(
      `SELECT id, name, slug, framework, root_directory, production_branch,
        repository_full_name, created_at, updated_at
       FROM projects
       WHERE workspace_id = ? AND deleted_at IS NULL
       ORDER BY updated_at DESC
       LIMIT 100`,
    ).bind(env.CLOUD_WORKSPACE_ID).all<ProjectRow>()

    return response({ success: true, projects: result.results ?? [] })
  } catch {
    return response({ success: false, error: 'PROJECTS_QUERY_FAILED' }, 500)
  }
}

export const onRequestPost = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context
  const actor = await authorize(request, env)
  if (!actor) return response({ success: false, error: 'ACCESS_DENIED' }, 403)

  // Reject cross-origin browser submissions. The dashboard calls this endpoint same-origin.
  const origin = request.headers.get('origin')
  if (!origin || origin !== new URL(request.url).origin) {
    return response({ success: false, error: 'INVALID_ORIGIN' }, 403)
  }

  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return response({ success: false, error: 'JSON_REQUIRED' }, 415)
  }
  if (!configured(env)) {
    return response({
      success: false,
      error: 'PROJECTS_STORAGE_NOT_CONFIGURED',
      message: 'Projects API menunggu database control plane khusus Ellaria Cloud.',
    }, 503)
  }

  let input: { name?: unknown; slug?: unknown }
  try {
    input = await request.json() as { name?: unknown; slug?: unknown }
  } catch {
    return response({ success: false, error: 'INVALID_JSON' }, 400)
  }

  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const slug = typeof input.slug === 'string' ? input.slug.trim().toLowerCase() : ''
  if (name.length < 2 || name.length > 80 || !validSlug(slug)) {
    return response({
      success: false,
      error: 'INVALID_PROJECT',
      message: 'Nama harus 2–80 karakter dan slug 2–48 karakter (huruf kecil, angka, tanda hubung).',
    }, 400)
  }

  const id = crypto.randomUUID()
  try {
    await env.CLOUD_DB.prepare(
      `INSERT INTO projects
        (id, workspace_id, name, slug, root_directory, production_branch, created_by)
       VALUES (?, ?, ?, ?, '/', 'main', ?)`,
    ).bind(id, env.CLOUD_WORKSPACE_ID, name, slug, actor).run()

    const project = await env.CLOUD_DB.prepare(
      `SELECT id, name, slug, framework, root_directory, production_branch,
        repository_full_name, created_at, updated_at
       FROM projects WHERE id = ? AND workspace_id = ? LIMIT 1`,
    ).bind(id, env.CLOUD_WORKSPACE_ID).first<ProjectRow>()

    if (!project) return response({ success: false, error: 'PROJECT_CREATE_UNCONFIRMED' }, 500)
    return response({ success: true, project }, 201)
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (/unique|constraint/i.test(message)) {
      return response({ success: false, error: 'PROJECT_SLUG_TAKEN' }, 409)
    }
    return response({ success: false, error: 'PROJECT_CREATE_FAILED' }, 500)
  }
}
