interface AccessJwk extends JsonWebKey { kid?: string }
interface AccessClaims {
  aud?: string | string[]
  email?: string
  exp?: number
  nbf?: number
  iss?: string
}
interface D1Database { prepare(query: string): D1PreparedStatement }
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean }>
  first<T = Record<string, unknown>>(): Promise<T | null>
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>
}
interface Env {
  CF_ACCESS_TEAM_DOMAIN?: string
  CF_ACCESS_AUD?: string
  CLOUD_DASHBOARD_ALLOWED_EMAIL?: string
  CLOUD_WORKSPACE_ID?: string
  CLOUD_DB?: D1Database
  GITHUB_APP_ID?: string
  GITHUB_APP_PRIVATE_KEY?: string
}
interface InstallationRow {
  id: string
  installation_id: string
  account_login: string
  account_type: string
  created_at: string
}
interface ProjectRow { id: string }
interface GitHubRepo {
  id: number
  full_name: string
  name: string
  private: boolean
  default_branch: string
  html_url: string
}
interface GitHubReposResponse {
  total_count: number
  repositories: GitHubRepo[]
}
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), {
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
function base64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}
function encodeJson(value: unknown): string {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)))
}
async function authorize(request: Request, env: Env): Promise<boolean> {
  const team = env.CF_ACCESS_TEAM_DOMAIN?.trim().replace(/^https?:\/\//, '').replace(/\/$/, '')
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
        (claims.nbf && claims.nbf > now) ||
        claims.email?.trim().toLowerCase() !== allowed) return false
    const response = await fetch(`${issuer}/cdn-cgi/access/certs`, {
      headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return false
    const certs = await response.json() as { keys?: AccessJwk[] }
    const jwk = certs.keys?.find((key) => key.kid === header.kid)
    if (!jwk) return false
    const key = await crypto.subtle.importKey(
      'jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'],
    )
    return crypto.subtle.verify(
      { name: 'RSASSA-PKCS1-v1_5' }, key, decode(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    )
  } catch { return false }
}
function derLength(length: number): Uint8Array {
  if (length < 0x80) return new Uint8Array([length])
  const bytes: number[] = []
  let value = length
  while (value > 0) { bytes.unshift(value & 0xff); value >>>= 8 }
  return new Uint8Array([0x80 | bytes.length, ...bytes])
}
function der(tag: number, content: Uint8Array): Uint8Array {
  return new Uint8Array([tag, ...derLength(content.length), ...content])
}
function pkcs1ToPkcs8(pkcs1: Uint8Array): Uint8Array {
  const algorithm = new Uint8Array([
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
  ])
  const version = new Uint8Array([0x02, 0x01, 0x00])
  const octets = der(0x04, pkcs1)
  return der(0x30, new Uint8Array([...version, ...algorithm, ...octets]))
}
async function createAppJwt(env: Env): Promise<string> {
  const appId = env.GITHUB_APP_ID?.trim()
  const pem = env.GITHUB_APP_PRIVATE_KEY?.trim()
  if (!appId || !/^\d+$/.test(appId) || !pem) throw new Error('GITHUB_APP_NOT_CONFIGURED')
  const normalized = pem.replace(/\\n/g, '\n')
  const isPkcs1 = normalized.includes('-----BEGIN RSA PRIVATE KEY-----')
  const base64 = normalized.replace(/-----BEGIN (?:RSA )?PRIVATE KEY-----|-----END (?:RSA )?PRIVATE KEY-----|\s/g, '')
  if (!base64) throw new Error('GITHUB_APP_KEY_INVALID')
  const rawKey = decode(base64)
  const keyBytes = isPkcs1 ? pkcs1ToPkcs8(rawKey) : rawKey
  const key = await crypto.subtle.importKey(
    'pkcs8', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'],
  )
  const now = Math.floor(Date.now() / 1000)
  const unsigned = `${encodeJson({ alg: 'RS256', typ: 'JWT' })}.${encodeJson({ iat: now - 30, exp: now + 8 * 60, iss: appId })}`
  const signature = await crypto.subtle.sign(
    { name: 'RSASSA-PKCS1-v1_5' }, key, new TextEncoder().encode(unsigned),
  )
  return `${unsigned}.${base64Url(new Uint8Array(signature))}`
}
async function githubRequest<T>(path: string, token: string, method = 'GET'): Promise<T> {
  const response = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Ellaria-Cloud',
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(method === 'POST' ? { body: '{}' } : {}),
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) {
    if (response.status === 404 || response.status === 401 || response.status === 403) {
      throw new Error('GITHUB_INSTALLATION_ACCESS_FAILED')
    }
    throw new Error('GITHUB_API_REQUEST_FAILED')
  }
  return response.json() as Promise<T>
}
async function installationToken(env: Env, installationId: string): Promise<string> {
  const jwt = await createAppJwt(env)
  const result = await githubRequest<{ token?: string }>(
    `/app/installations/${encodeURIComponent(installationId)}/access_tokens`, jwt, 'POST',
  )
  if (!result.token) throw new Error('GITHUB_TOKEN_EXCHANGE_FAILED')
  return result.token
}
async function listRepositories(token: string): Promise<{ repositories: GitHubRepo[]; truncated: boolean }> {
  const repositories: GitHubRepo[] = []
  let total = 0
  for (let page = 1; page <= 3; page++) {
    const result = await githubRequest<GitHubReposResponse>(
      `/installation/repositories?per_page=100&page=${page}`, token,
    )
    total = Number.isSafeInteger(result.total_count) ? result.total_count : total
    const batch = Array.isArray(result.repositories) ? result.repositories : []
    repositories.push(...batch.filter((repo) =>
      Number.isSafeInteger(repo.id) && typeof repo.full_name === 'string' &&
      typeof repo.default_branch === 'string',
    ))
    if (repositories.length >= total || batch.length < 100) break
  }
  return {
    repositories: repositories.slice(0, 300).map((repo) => ({
      id: repo.id, full_name: repo.full_name, name: repo.name,
      private: repo.private, default_branch: repo.default_branch, html_url: repo.html_url,
    })),
    truncated: total > repositories.length,
  }
}
interface GitHubBranch { name: string; protected: boolean }
async function listBranches(token: string, fullName: string): Promise<GitHubBranch[]> {
  const parts = fullName.split('/')
  if (parts.length !== 2 || parts.some((part) => !part)) throw new Error('INVALID_REPOSITORY_NAME')
  const owner = encodeURIComponent(parts[0])
  const repo = encodeURIComponent(parts[1])
  const branches: GitHubBranch[] = []
  for (let page = 1; page <= 3; page++) {
    const batch = await githubRequest<GitHubBranch[]>(
      `/repos/${owner}/${repo}/branches?per_page=100&page=${page}`, token,
    )
    if (!Array.isArray(batch)) break
    branches.push(...batch.filter((branch) => typeof branch.name === 'string'))
    if (batch.length < 100) break
  }
  return branches.slice(0, 300)
}
function configured(env: Env): boolean {
  return Boolean(env.CLOUD_DB && env.CLOUD_WORKSPACE_ID)
}
async function getInstallation(env: Env, installationId: string): Promise<InstallationRow | null> {
  return env.CLOUD_DB!.prepare(
    `SELECT id, installation_id, account_login, account_type, created_at
     FROM github_installations WHERE installation_id = ? AND workspace_id = ? LIMIT 1`,
  ).bind(installationId, env.CLOUD_WORKSPACE_ID).first<InstallationRow>()
}
export const onRequestGet = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context
  if (!await authorize(request, env)) return json({ success: false, error: 'ACCESS_DENIED' }, 403)
  if (!configured(env)) return json({ success: false, error: 'CLOUD_STORAGE_NOT_CONFIGURED' }, 503)
  const installationId = new URL(request.url).searchParams.get('installation_id')
  try {
    if (!installationId) {
      const result = await env.CLOUD_DB!.prepare(
        `SELECT id, installation_id, account_login, account_type, created_at
         FROM github_installations WHERE workspace_id = ? ORDER BY account_login ASC LIMIT 50`,
      ).bind(env.CLOUD_WORKSPACE_ID).all<InstallationRow>()
      return json({ success: true, installations: result.results ?? [] })
    }
    if (!/^\d{1,20}$/.test(installationId)) return json({ success: false, error: 'INVALID_INSTALLATION_ID' }, 400)
    const installation = await getInstallation(env, installationId)
    if (!installation) return json({ success: false, error: 'INSTALLATION_NOT_FOUND' }, 404)
    const token = await installationToken(env, installation.installation_id)
    const repositoryId = new URL(request.url).searchParams.get('repository_id')
    if (repositoryId) {
      if (!/^\d{1,20}$/.test(repositoryId)) return json({ success: false, error: 'INVALID_REPOSITORY_ID' }, 400)
      const available = await listRepositories(token)
      const repository = available.repositories.find((item) => String(item.id) === repositoryId)
      if (!repository) return json({ success: false, error: 'REPOSITORY_NOT_AVAILABLE' }, 404)
      const branches = await listBranches(token, repository.full_name)
      return json({
        success: true,
        branches,
        default_branch: repository.default_branch,
        truncated: branches.length === 300,
      })
    }
    const result = await listRepositories(token)
    return json({
      success: true,
      repositories: result.repositories,
      truncated: result.truncated,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'GITHUB_APP_NOT_CONFIGURED') return json({ success: false, error: message }, 503)
    if (message === 'GITHUB_APP_KEY_INVALID') return json({ success: false, error: message }, 503)
    if (message === 'GITHUB_INSTALLATION_ACCESS_FAILED') return json({ success: false, error: message }, 403)
    return json({ success: false, error: 'GITHUB_REPOSITORY_LOOKUP_FAILED' }, 502)
  }
}
export const onRequestPost = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context
  if (!await authorize(request, env)) return json({ success: false, error: 'ACCESS_DENIED' }, 403)
  const origin = request.headers.get('origin')
  if (!origin || origin !== new URL(request.url).origin) return json({ success: false, error: 'INVALID_ORIGIN' }, 403)
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return json({ success: false, error: 'JSON_REQUIRED' }, 415)
  }
  if (!configured(env)) return json({ success: false, error: 'CLOUD_STORAGE_NOT_CONFIGURED' }, 503)
  let input: { project_id?: unknown; installation_id?: unknown; repository_id?: unknown; production_branch?: unknown }
  try { input = await request.json() as typeof input } catch {
    return json({ success: false, error: 'INVALID_JSON' }, 400)
  }
  const projectId = typeof input.project_id === 'string' ? input.project_id.trim() : ''
  const installationId = typeof input.installation_id === 'string' ? input.installation_id.trim() : ''
  const repositoryId = typeof input.repository_id === 'string' ? input.repository_id.trim() : ''
  if (!projectId || projectId.length > 80 || !/^\d{1,20}$/.test(installationId) ||
      !/^\d{1,20}$/.test(repositoryId)) {
    return json({ success: false, error: 'INVALID_REPOSITORY_SELECTION' }, 400)
  }
  try {
    const project = await env.CLOUD_DB!.prepare(
      'SELECT id FROM projects WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL LIMIT 1',
    ).bind(projectId, env.CLOUD_WORKSPACE_ID).first<ProjectRow>()
    if (!project) return json({ success: false, error: 'PROJECT_NOT_FOUND' }, 404)
    const installation = await getInstallation(env, installationId)
    if (!installation) return json({ success: false, error: 'INSTALLATION_NOT_FOUND' }, 404)
    const token = await installationToken(env, installation.installation_id)
    const result = await listRepositories(token)
    const repository = result.repositories.find((item) => String(item.id) === repositoryId)
    if (!repository) return json({ success: false, error: 'REPOSITORY_NOT_AVAILABLE' }, 404)
    const requestedBranch = typeof input.production_branch === 'string'
      ? input.production_branch.trim()
      : repository.default_branch
    if (!requestedBranch || requestedBranch.length > 255) {
      return json({ success: false, error: 'INVALID_PRODUCTION_BRANCH' }, 400)
    }
    const branches = await listBranches(token, repository.full_name)
    if (!branches.some((branch) => branch.name === requestedBranch) &&
        requestedBranch !== repository.default_branch) {
      return json({ success: false, error: 'BRANCH_NOT_AVAILABLE' }, 400)
    }

    const saved = await env.CLOUD_DB!.prepare(
      `INSERT INTO project_repositories
       (id, project_id, installation_id, repository_id, repository_full_name, default_branch)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(project_id) DO UPDATE SET
         installation_id = excluded.installation_id,
         repository_id = excluded.repository_id,
         repository_full_name = excluded.repository_full_name,
         default_branch = excluded.default_branch,
         connected_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    ).bind(
      crypto.randomUUID(), projectId, installation.id, String(repository.id),
      repository.full_name, repository.default_branch,
    ).run()
    if (!saved.success) throw new Error('REPOSITORY_SAVE_FAILED')
    await env.CLOUD_DB!.prepare(
      `UPDATE projects SET repository_full_name = ?, repository_id = ?, production_branch = ?,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND workspace_id = ?`,
    ).bind(repository.full_name, String(repository.id), requestedBranch, projectId, env.CLOUD_WORKSPACE_ID).run()
    return json({
      success: true,
      repository: {
        id: repository.id, full_name: repository.full_name,
        default_branch: repository.default_branch, production_branch: requestedBranch, private: repository.private,
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'GITHUB_APP_NOT_CONFIGURED' || message === 'GITHUB_APP_KEY_INVALID') {
      return json({ success: false, error: message }, 503)
    }
    if (message === 'GITHUB_INSTALLATION_ACCESS_FAILED') return json({ success: false, error: message }, 403)
    return json({ success: false, error: 'REPOSITORY_CONNECT_FAILED' }, 502)
  }
}
