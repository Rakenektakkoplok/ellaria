import type Redis from 'ioredis'

let redisPromise: Promise<Redis | null> | null = null

/**
 * Redis is an optional cache, never a correctness dependency. Load the Node
 * TCP client only when a cache operation actually needs it; importing this
 * module must not open a socket during Next.js/Worker module initialization.
 */
async function getRedis(): Promise<Redis | null> {
  if (!process.env.REDIS_URL) return null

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
    const client = await getRedis()
    if (!client) return null
    try {
      return await client.get(key)
    } catch {
      return null
    }
  }

  static async set(key: string, value: string, ttl?: number): Promise<void> {
    const client = await getRedis()
    if (!client) return
    try {
      if (ttl) {
        await client.setex(key, ttl, value)
      } else {
        await client.set(key, value)
      }
    } catch {
      // Ignore cache errors; Redis is not a source of truth.
    }
  }

  static async delete(key: string): Promise<void> {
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
        return JSON.parse(cached)
      } catch {
        // If parsing fails, ignore the cache and refresh from the source.
      }
    }

    const data = await fetchFn()
    await this.set(key, JSON.stringify(data), ttl)
    return data
  }
}
