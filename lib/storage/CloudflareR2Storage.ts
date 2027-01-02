import type { StorageFile, StorageProvider } from './StorageProvider'

type R2ObjectLike = {
  size: number
  uploaded: Date
  arrayBuffer(): Promise<ArrayBuffer>
}

type R2BucketLike = {
  put(key: string, value: ArrayBuffer | ArrayBufferView, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>
  get(key: string): Promise<R2ObjectLike | null>
  head(key: string): Promise<{ size: number; uploaded: Date } | null>
  delete(key: string): Promise<void>
  list(options: { prefix: string; cursor?: string; limit?: number }): Promise<{
    objects: Array<{ key: string; size: number; uploaded: Date }>
    truncated: boolean
    cursor?: string
  }>
}

function validateKey(key: string): string {
  if (!key || key.startsWith('/') || key.includes('\\') || key.includes('\0') ||
    key.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new Error('Invalid storage key')
  }
  return key
}

function validatePrefix(prefix: string): string {
  const normalized = prefix.replace(/\/+$/, '')
  return `${validateKey(normalized)}/`
}

function storageRoute(key: string): string {
  return `/api/storage/${validateKey(key).split('/').map(encodeURIComponent).join('/')}`
}

export class CloudflareR2StorageProvider implements StorageProvider {
  constructor(private readonly bucket: R2BucketLike) {}

  async upload(key: string, data: Buffer, mimeType: string): Promise<string> {
    const safeKey = validateKey(key)
    await this.bucket.put(safeKey, new Uint8Array(data), {
      httpMetadata: { contentType: mimeType },
    })
    return storageRoute(safeKey)
  }

  async getUrl(key: string, _signed = false): Promise<string> {
    return storageRoute(validateKey(key))
  }

  async getSignedUrl(key: string, _expiresIn = 300): Promise<string> {
    // R2 binding URLs are never exposed directly. The storage route enforces
    // the existing proof/chapter entitlement and watermark checks.
    return storageRoute(validateKey(key))
  }

  async read(key: string): Promise<Buffer> {
    const safeKey = validateKey(key)
    const object = await this.bucket.get(safeKey)
    if (!object) throw new Error('Storage object not found')
    return Buffer.from(await object.arrayBuffer())
  }

  async readObject(key: string): Promise<Buffer> {
    return this.read(key)
  }

  async readPrivateFile(key: string): Promise<Buffer> {
    const safeKey = validateKey(key)
    if (!safeKey.startsWith('proofs/') && !safeKey.startsWith('chapters/')) {
      throw new Error('Private file access denied')
    }
    return this.read(safeKey)
  }

  async exists(key: string): Promise<boolean> {
    return Boolean(await this.bucket.head(validateKey(key)))
  }

  async delete(key: string): Promise<void> {
    await this.bucket.delete(validateKey(key))
  }

  async list(prefix: string): Promise<StorageFile[]> {
    const safePrefix = validatePrefix(prefix)
    const files: StorageFile[] = []
    let cursor: string | undefined
    do {
      const page = await this.bucket.list({ prefix: safePrefix, cursor, limit: 1000 })
      for (const object of page.objects) {
        if (!object.key || object.key.endsWith('/')) continue
        files.push({ key: object.key, size: object.size, lastModified: object.uploaded })
      }
      cursor = page.truncated ? page.cursor : undefined
    } while (cursor)
    return files
  }
}
