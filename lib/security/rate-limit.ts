import { NextResponse } from 'next/server'

interface RateLimitConfig {
  max: number
  window: number // in seconds
}

interface RateLimitEntry {
  count: number
  resetAt: number
}

// This store is intentionally isolate-local. It is a best-effort fallback,
// not a distributed security boundary; use a shared rate-limit provider for
// limits that must be consistent across serverless/Worker instances.
const rateLimitStore = new Map<string, RateLimitEntry>()
const MAX_RATE_LIMIT_KEYS = 10_000

export function rateLimit(
  ip: string,
  config: RateLimitConfig = { max: 10, window: 60 }
) {
  const now = Date.now()
  const key = ip

  // Expired entries are replaced when their key is requested. The hard
  // capacity bound below evicts the oldest key, avoiding a full-map scan on
  // every request while keeping this isolate-local fallback memory-bounded.

  const entry = rateLimitStore.get(key)

  if (!entry || now > entry.resetAt) {
    // Bound memory if an attacker supplies many distinct IP identifiers.
    if (rateLimitStore.size >= MAX_RATE_LIMIT_KEYS) {
      const oldestKey = rateLimitStore.keys().next().value
      if (oldestKey !== undefined) rateLimitStore.delete(oldestKey)
    }

    rateLimitStore.set(key, {
      count: 1,
      resetAt: now + config.window * 1000,
    })
    return { allowed: true }
  }

  if (entry.count >= config.max) {
    return {
      allowed: false,
      resetAt: entry.resetAt,
    }
  }

  entry.count++
  return { allowed: true }
}

async function rateLimitFromRedisRest(
  ip: string,
  config: RateLimitConfig
): Promise<{ allowed: boolean; resetAt?: number } | null> {
  let isWorker = false
  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare')
    getCloudflareContext()
    isWorker = true
  } catch {
    return null
  }
  if (!isWorker) return null

  const url = process.env.REDIS_REST_URL?.replace(/\\/+$/, '')
  const token = process.env.REDIS_REST_TOKEN
  if (!url || !token) return null

  const key = `ellaria:rate-limit:${config.window}:${config.max}:${ip}`
  const script = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]); end; local ttl=redis.call('PTTL',KEYS[1]); return {n,ttl}"
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['EVAL', script, '1', key, String(config.window * 1000)]),
      cache: 'no-store',
    })
    if (!response.ok) return null
    const payload = await response.json() as { result?: unknown }
    if (!Array.isArray(payload.result) || payload.result.length < 2) return null
    const count = Number(payload.result[0])
    const ttl = Number(payload.result[1])
    if (!Number.isFinite(count) || !Number.isFinite(ttl) || ttl < 0) return null
    return {
      allowed: count <= config.max,
      resetAt: Date.now() + ttl,
    }
  } catch {
    return null
  }
}

async function checkRateLimit(
  ip: string,
  config: RateLimitConfig
): Promise<{ allowed: boolean; resetAt?: number }> {
  const shared = await rateLimitFromRedisRest(ip, config)
  return shared ?? rateLimit(ip, config)
}

export function withRateLimit<Args extends unknown[]>(
  handler: (req: Request, ...args: Args) => Response | Promise<Response>,
  config?: RateLimitConfig
) {
  return async (req: Request, ...args: Args): Promise<Response> => {
    const forwardedFor = req.headers.get('x-forwarded-for')
    const ip =
      req.headers.get('cf-connecting-ip') ||
      req.headers.get('x-real-ip') ||
      forwardedFor?.split(',')[0]?.trim() ||
      'unknown'
    const result = await checkRateLimit(ip, config ?? { max: 10, window: 60 })

    if (!result.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: 'Terlalu banyak permintaan. Silakan coba lagi nanti.',
        },
        {
          status: 429,
          headers: {
            'X-RateLimit-Reset': String(result.resetAt),
          },
        }
      )
    }

    return handler(req, ...args)
  }
}
