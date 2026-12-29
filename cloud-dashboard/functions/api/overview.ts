type AccessJwk = JsonWebKey & { kid?: string }

interface Env {
  CF_ACCESS_TEAM_DOMAIN: string
  CF_ACCESS_AUD: string
  CLOUD_DASHBOARD_ALLOWED_EMAIL: string
  CLOUDFLARE_API_TOKEN: string
  CLOUDFLARE_ACCOUNT_ID: string
}

interface AccessJwtHeader {
  alg?: string
  kid?: string
  typ?: string
}

interface AccessJwtClaims {
  aud?: string | string[]
  email?: string
  exp?: number
  nbf?: number
  iss?: string
}

interface CloudflareEnvelope<T> {
  success: boolean
  result?: T
  errors?: Array<{ code?: number; message?: string }>
}

interface ServiceResult {
  status: 'connected' | 'not_configured' | 'error'
  count: number | null
  error?: string
}

let cachedJwks: { keys: AccessJwk[]; expiresAt: number } | null = null

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function decodeJson<T>(value: string): T {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value))) as T
}

async function getAccessKeys(issuer: string): Promise<AccessJwk[]> {
  if (cachedJwks && cachedJwks.expiresAt > Date.now()) return cachedJwks.keys

  const response = await fetch(`${issuer}/cdn-cgi/access/certs`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) throw new Error('Access signing keys unavailable')

  const data = await response.json() as { keys?: AccessJwk[] }
  if (!Array.isArray(data.keys) || data.keys.length === 0) {
    throw new Error('Access signing keys unavailable')
  }

  cachedJwks = { keys: data.keys, expiresAt: Date.now() + 15 * 60 * 1000 }
  return data.keys
}

async function verifyAccess(request: Request, env: Env): Promise<boolean> {
  const domain = env.CF_ACCESS_TEAM_DOMAIN?.trim().replace(/^https?:\/\//, '').replace(/\/$/, '')
  const audience = env.CF_ACCESS_AUD?.trim()
  const allowedEmail = env.CLOUD_DASHBOARD_ALLOWED_EMAIL?.trim().toLowerCase()
  if (!domain || !audience || !allowedEmail) return false

  const token = request.headers.get('cf-access-jwt-assertion')
  if (!token) return false

  try {
    const parts = token.split('.')
    if (parts.length !== 3) return false

    const header = decodeJson<AccessJwtHeader>(parts[0])
    const claims = decodeJson<AccessJwtClaims>(parts[1])
    if (header.alg !== 'RS256' || !header.kid) return false

    const issuer = `https://${domain}`
    const now = Math.floor(Date.now() / 1000)
    const tokenAudiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
    if (
      claims.iss !== issuer ||
      !tokenAudiences.includes(audience) ||
      !claims.exp ||
      claims.exp <= now ||
      (claims.nbf && claims.nbf > now) ||
      claims.email?.toLowerCase() !== allowedEmail
    ) return false

    const keys = await getAccessKeys(issuer)
    const jwk = keys.find((key) => key.kid === header.kid)
    if (!jwk) return false

    const publicKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    )

    return crypto.subtle.verify(
      { name: 'RSASSA-PKCS1-v1_5' },
      publicKey,
      decodeBase64Url(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    )
  } catch {
    return false
  }
}

async function cloudflareRequest<T>(path: string, token: string): Promise<CloudflareEnvelope<T>> {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(8000),
  })

  const payload = await response.json() as CloudflareEnvelope<T>
  if (!response.ok || !payload.success) {
    const message = payload.errors?.map((item) => item.message).filter(Boolean).join('; ')
      || `Cloudflare API returned HTTP ${response.status}`
    const error = new Error(message) as Error & { code?: number }
    error.code = payload.errors?.[0]?.code
    throw error
  }

  return payload
}

function serviceResult<T>(
  result: PromiseSettledResult<CloudflareEnvelope<T>>,
  getCount: (value: T | undefined) => number,
): ServiceResult {
  if (result.status === 'rejected') {
    const error = result.reason as Error & { code?: number }
    if (error.code === 10042) {
      return { status: 'not_configured', count: null }
    }
    return {
      status: 'error',
      count: null,
      error: error.message || 'Cloudflare API request failed',
    }
  }

  return {
    status: 'connected',
    count: getCount(result.value.result),
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  })
}

export const onRequestGet = async (context: {
  request: Request
  env: Env
}): Promise<Response> => {
  const { request, env } = context

  if (!await verifyAccess(request, env)) {
    return json({ success: false, error: 'Access denied' }, 403)
  }

  if (!env.CLOUDFLARE_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) {
    return json({
      success: true,
      configured: false,
      services: {
        workers: { status: 'not_configured', count: null },
        pages: { status: 'not_configured', count: null },
        r2: { status: 'not_configured', count: null },
        hyperdrive: { status: 'not_configured', count: null },
      },
      checkedAt: new Date().toISOString(),
    })
  }

  const base = `/accounts/${encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID)}`
  const token = env.CLOUDFLARE_API_TOKEN

  const [workers, pages, r2, hyperdrive] = await Promise.allSettled([
    cloudflareRequest<Array<{ id: string }>>(`${base}/workers/scripts`, token),
    cloudflareRequest<Array<{ name: string }>>(`${base}/pages/projects`, token),
    cloudflareRequest<{ buckets: Array<{ name: string }> }>(`${base}/r2/buckets`, token),
    cloudflareRequest<Array<{ id: string }>>(`${base}/hyperdrive/configs`, token),
  ])

  const services = {
    workers: serviceResult(workers, (value) => value?.length ?? 0),
    pages: serviceResult(pages, (value) => value?.length ?? 0),
    r2: serviceResult(r2, (value) => value?.buckets?.length ?? 0),
    hyperdrive: serviceResult(hyperdrive, (value) => value?.length ?? 0),
  }

  return json({
    success: true,
    configured: true,
    services,
    totals: {
      workers: services.workers.count,
      pages: services.pages.count,
      buckets: services.r2.count,
      hyperdrive: services.hyperdrive.count,
    },
    checkedAt: new Date().toISOString(),
  })
}
