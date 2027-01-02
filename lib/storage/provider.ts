import type { StorageProvider, StorageFile } from './StorageProvider'
import { getCloudflareContext } from '@opennextjs/cloudflare'

type WorkerR2Bucket = {
  put(key: string, value: ArrayBuffer | ArrayBufferView | ReadableStream | string, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>
  head(key: string): Promise<{ key: string; size: number; uploaded: Date } | null>
  delete(key: string): Promise<void>
  list(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<{ objects: Array<{ key: string; size: number; uploaded: Date }>; truncated: boolean; cursor?: string }>
}

function validateKey(key: string): string {
  if (!key || key.startsWith('/') || key.includes('\\') ||
      key.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new Error('Invalid storage key')
  }
  return key
}

function storageRoute(key: string): string {
  return `/api/storage/${validateKey(key).split('/').map(encodeURIComponent).join('/')}`
}

function isProtected(key: string): boolean {
  return key.startsWith('proofs/') || key.startsWith('chapters/')
}

/**
 * Resolve storage per request. Node filesystem and S3 SDK providers are
 * dynamically imported only on Node runtimes, keeping them out of Worker
 * initialization. Workers opt in by providing an ELLARIA_BUCKET R2 binding.
 */
class RuntimeStorageProvider implements StorageProvider {
  private workerContext(): { bucket: WorkerR2Bucket } | null {
    try {
      const context = getCloudflareContext()
      const bucket = (context.env as Record<string, unknown>).ELLARIA_BUCKET
      return bucket && typeof bucket === 'object' ? { bucket: bucket as WorkerR2Bucket } : null
    } catch {
      return null
    }
  }

  private async nodeProvider(): Promise<StorageProvider> {
    const configured = process.env.STORAGE_PROVIDER?.trim().toLowerCase()
    const production = process.env.NODE_ENV === 'production' ||
      process.env.NETLIFY === 'true' || process.env.VERCEL === '1' ||
      process.env.VERCEL === 'true'
    if (production && (!configured || configured === 'local')) {
      throw new Error('STORAGE_PROVIDER must be configured as "r2" or "b2" in production/serverless environments.')
    }
    if (configured === 'b2') {
      const { B2StorageProvider } = await import('./B2Storage')
      return new B2StorageProvider()
    }
    if (configured === 'r2') {
      const { R2StorageProvider } = await import('./R2Storage')
      return new R2StorageProvider()
    }
    if (!configured || configured === 'local') {
      const { LocalStorageProvider } = await import('./LocalStorage')
      return new LocalStorageProvider()
    }
    throw new Error(`Unsupported STORAGE_PROVIDER "${configured}".`)
  }

  private async resolve(): Promise<{ bucket: WorkerR2Bucket } | { provider: StorageProvider }> {
    const worker = this.workerContext()
    if (worker) return worker
    try {
      getCloudflareContext()
      throw new Error('Cloudflare R2 binding ELLARIA_BUCKET is unavailable.')
    } catch (error) {
      if (error instanceof Error && error.message.includes('ELLARIA_BUCKET')) throw error
    }
    return { provider: await this.nodeProvider() }
  }

  async upload(key: string, data: Buffer, mimeType: string): Promise<string> {
    const safe = validateKey(key)
    const target = await this.resolve()
    if ('bucket' in target) {
      await target.bucket.put(safe, new Uint8Array(data), { httpMetadata: { contentType: mimeType } })
      const publicUrl = (process.env.R2_PUBLIC_URL || '').replace(/\\/+$/, '')
      return !isProtected(safe) && publicUrl
        ? `${publicUrl}/${safe.split('/').map(encodeURIComponent).join('/')}`
        : storageRoute(safe)
    }
    return target.provider.upload(safe, data, mimeType)
  }

  async getUrl(key: string, signed = false): Promise<string> {
    const safe = validateKey(key)
    const target = await this.resolve()
    if ('bucket' in target) {
      const publicUrl = (process.env.R2_PUBLIC_URL || '').replace(/\\/+$/, '')
      return !isProtected(safe) && !signed && publicUrl
        ? `${publicUrl}/${safe.split('/').map(encodeURIComponent).join('/')}`
        : storageRoute(safe)
    }
    return target.provider.getUrl(safe, signed)
  }

  async getSignedUrl(key: string, expiresIn = 300): Promise<string> {
    const safe = validateKey(key)
    const target = await this.resolve()
    if ('bucket' in target) return storageRoute(safe)
    return target.provider.getSignedUrl(safe, expiresIn)
  }

  async exists(key: string): Promise<boolean> {
    const safe = validateKey(key)
    const target = await this.resolve()
    if ('bucket' in target) return Boolean(await target.bucket.head(safe))
    return target.provider.exists(safe)
  }

  async delete(key: string): Promise<void> {
    const safe = validateKey(key)
    const target = await this.resolve()
    if ('bucket' in target) return target.bucket.delete(safe)
    return target.provider.delete(safe)
  }

  async readObject(key: string): Promise<Buffer> {
    const safe = validateKey(key)
    const target = await this.resolve()
    if ('bucket' in target) {
      const object = await target.bucket.get(safe)
      if (!object) throw new Error('Stored file not found')
      return Buffer.from(await object.arrayBuffer())
    }
    if (target.provider.readObject) return target.provider.readObject(safe)
    if (isProtected(safe) && target.provider.readPrivateFile) return target.provider.readPrivateFile(safe)
    const signedUrl = await target.provider.getSignedUrl(safe, 60)
    const response = await fetch(signedUrl, { cache: 'no-store' })
    if (!response.ok) throw new Error('Stored object read failed')
    return Buffer.from(await response.arrayBuffer())
  }

  async readPrivateFile(key: string): Promise<Buffer> {
    const safe = validateKey(key)
    if (!isProtected(safe)) throw new Error('Private file access denied')
    return this.readObject(safe)
  }

  async list(prefix: string): Promise<StorageFile[]> {
    const normalized = prefix.replace(/\\/+$/, '')
    const safePrefix = `${validateKey(normalized)}/`
    const target = await this.resolve()
    if (!('bucket' in target)) {
      return target.provider.list ? target.provider.list(prefix) : []
    }
    const files: StorageFile[] = []
    let cursor: string | undefined
    do {
      const page = await target.bucket.list({ prefix: safePrefix, cursor, limit: 1000 })
      files.push(...page.objects.filter((item) => !item.key.endsWith('/')).map((item) => ({
        key: item.key,
        lastModified: item.uploaded ?? null,
        size: item.size ?? null,
      })))
      cursor = page.truncated ? page.cursor : undefined
    } while (cursor)
    return files
  }
}

let storageProvider: StorageProvider | undefined

export function getStorageProvider(): StorageProvider {
  if (!storageProvider) storageProvider = new RuntimeStorageProvider()
  return storageProvider
}
