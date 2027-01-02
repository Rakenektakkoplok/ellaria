import type { StorageFile, StorageProvider } from './StorageProvider'

type R2BucketBinding = ConstructorParameters<typeof import('./CloudflareR2Storage').CloudflareR2StorageProvider>[0]

let nodeStorageProvider: StorageProvider | undefined

function isNodeRuntime() {
  return process.env.VERCEL === '1' ||
    process.env.VERCEL === 'true' ||
    process.env.NETLIFY === 'true' ||
    process.env.NODE_ENV === 'development'
}

async function resolveStorageProvider(): Promise<StorageProvider> {
  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare')
    const context = await getCloudflareContext({ async: true })
    const environment = context.env as unknown as {
      ELLARIA_BUCKET?: R2BucketBinding
    }

    if (environment.ELLARIA_BUCKET) {
      const { CloudflareR2StorageProvider } = await import('./CloudflareR2Storage')
      return new CloudflareR2StorageProvider(environment.ELLARIA_BUCKET)
    }

    throw new Error('Cloudflare ELLARIA_BUCKET binding is not configured.')
  } catch (error) {
    if (!isNodeRuntime()) throw error
  }

  if (nodeStorageProvider) return nodeStorageProvider

  const configuredProvider = process.env.STORAGE_PROVIDER?.trim().toLowerCase()
  const isProductionRuntime = process.env.NODE_ENV === 'production'
  const isKnownServerlessRuntime =
    process.env.NETLIFY === 'true' ||
    process.env.VERCEL === '1' ||
    process.env.VERCEL === 'true'

  if (
    (isProductionRuntime || isKnownServerlessRuntime) &&
    (!configuredProvider || configuredProvider === 'local')
  ) {
    throw new Error(
      'STORAGE_PROVIDER must be configured as "r2" or "b2" in production/serverless environments. Local storage is only supported for development.'
    )
  }

  const provider = configuredProvider || 'local'
  if (provider === 'b2') {
    const { B2StorageProvider } = await import('./B2Storage')
    nodeStorageProvider = new B2StorageProvider()
  } else if (provider === 'r2') {
    const { R2StorageProvider } = await import('./R2Storage')
    nodeStorageProvider = new R2StorageProvider()
  } else if (provider === 'local') {
    const { LocalStorageProvider } = await import('./LocalStorage')
    nodeStorageProvider = new LocalStorageProvider()
  } else {
    throw new Error(
      `Unsupported STORAGE_PROVIDER "${provider}". Use "r2" or "b2" for deployed storage, or "local" for development.`
    )
  }

  return nodeStorageProvider
}

async function readUsingSignedUrl(provider: StorageProvider, key: string): Promise<Buffer> {
  const url = await provider.getSignedUrl(key, 60)
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw new Error('Storage read failed')
  return Buffer.from(await response.arrayBuffer())
}

const runtimeStorageProvider: StorageProvider = {
  upload: async (key, data, mimeType) => (await resolveStorageProvider()).upload(key, data, mimeType),
  getUrl: async (key, signed) => (await resolveStorageProvider()).getUrl(key, signed),
  getSignedUrl: async (key, expiresIn) => (await resolveStorageProvider()).getSignedUrl(key, expiresIn),
  exists: async (key) => (await resolveStorageProvider()).exists(key),
  delete: async (key) => (await resolveStorageProvider()).delete(key),
  list: async (prefix) => {
    const provider = await resolveStorageProvider()
    if (!provider.list) throw new Error('Storage provider does not support listing objects.')
    return provider.list(prefix)
  },
  read: async (key) => {
    const provider = await resolveStorageProvider()
    if (provider.read) return provider.read(key)
    return readUsingSignedUrl(provider, key)
  },
  readObject: async (key) => {
    const provider = await resolveStorageProvider()
    if (provider.readObject) return provider.readObject(key)
    if (provider.read) return provider.read(key)
    return readUsingSignedUrl(provider, key)
  },
  readPrivateFile: async (key) => {
    const provider = await resolveStorageProvider()
    if (provider.readPrivateFile) return provider.readPrivateFile(key)
    return readUsingSignedUrl(provider, key)
  },
}

export function getStorageProvider(): StorageProvider {
  return runtimeStorageProvider
}
