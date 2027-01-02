import type Redis from 'ioredis'
import { getCloudflareContext } from '@opennextjs/cloudflare'

let redisPromise: Promise<Redis | null> | null = null

function isWorkerRequest(): boolean {
  try {
    getCloudflareContext()
    return true
  } catch {
    return false
  }
}

function getRestConfig(): { url: string; token: string } | null {
  const url = process.env.REDIS_REST_URL?.replace(/\\/+$/, '')
  const token = process.env.REDIS_REST_TOKEN
  return url && token ? { url, token } : null
}

async function redisRest<T>(command: string[]): Promise<T | null> {
  const config = getRestConfig()
  if (!config) return null
  try {
    const response = await fetch(config.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
      cache: 'no-store',
    })
    if (!response.ok) return null
    const payload = await response.json() as { result?: T; error?: string }
    return payload.error ? null : payload.result ?? null
  } catch {
    return null
  }
}

/**
 * Redis is an optional cache, never a correctness dependency. Workers use
 * the Redis-compatible HTTPS REST endpoint; the Node TCP client is loaded
 * only on Node runtimes and only when a cache operation needs it.
 */
async function getRedis(): Promise<Redis | null> {
  if (isWorkerRequest() || !process.env.REDIS_URL) return null

  if (!redisPromise) {
    redisPromise = import('ioredis')
      .then(({ default: RedisClient }) => {
        const client = new RedisClient(process.env.REDIS_URL!, {
          lazyConnect: true,
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
          retryStrategy: () => null,
        })
        return client.connect().then(() => client).catch(() => {
          client.disconnect()
          return null
        })
      })
      .catch(() => null)
  }

  return redisPromise
}

export class CacheService {
  static async get(key: string): Promise<string | null> {
    if (isWorkerRequest()) return redisRest<string>(['GET', key])
    const client = await getRedis()
    if (!client) return null
    try {
      return await client.get(key)
    } catch {
      return null
    }
  }

  static async set(key: string, value: string, ttl?: number): Promise<void> {
    if (isWorkerRequest()) {
      await redisRest<unknown>(ttl
        ? ['SET', key, value, 'EX', String(Math.max(1, Math.floor(ttl)))]
        : ['SET', key, value])
      return
    }
    const client = await getRedis()
    if (!client) return
    try {
      if (ttl) await client.setex(key, ttl, value)
      else await client.set(key, value)
    } catch {
      // Ignore cache errors; Redis is not a source of truth.
    }
  }

  static async delete(key: string): Promise<void> {
    if (isWorkerRequest()) {
      await redisRest<unknown>(['DEL', key])
      return
    }
    const client = await getRedis()
    if (!client) return
    try {
      await client.del(key)
    } catch {
      // Ignore cache errors; Redis is not a source of truth.
    }
  }

  static async getOrSet<T>(
    key: string,
    fetchFn: () => Promise<T>,
    ttl?: number
  ): Promise<T> {
    const cached = await this.get(key)
    if (cached) {
      try {
        return JSON.parse(cached) as T
      } catch {
        // If parsing fails, ignore the cache and refresh from the source.
      }
    }

    const data = await fetchFn()
    await this.set(key, JSON.stringify(data), ttl)
    return data
  }
}
