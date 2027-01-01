import type { StorageProvider } from './StorageProvider'
import { LocalStorageProvider } from './LocalStorage'
import { R2StorageProvider } from './R2Storage'
import { B2StorageProvider } from './B2Storage'

let storageProvider: StorageProvider | undefined

export function getStorageProvider(): StorageProvider {
  if (storageProvider) return storageProvider

  const configuredProvider = process.env.STORAGE_PROVIDER?.trim().toLowerCase()
  const isProductionRuntime = process.env.NODE_ENV === 'production'
  const isKnownServerlessRuntime =
    process.env.NETLIFY === 'true' ||
    process.env.VERCEL === '1' ||
    process.env.VERCEL === 'true'

  // Production/serverless filesystems are ephemeral. Never silently store
  // uploads on the local filesystem, including on Cloudflare Workers.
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
    storageProvider = new B2StorageProvider()
  } else if (provider === 'r2') {
    storageProvider = new R2StorageProvider()
  } else if (provider === 'local') {
    storageProvider = new LocalStorageProvider()
  } else {
    throw new Error(
      `Unsupported STORAGE_PROVIDER "${provider}". Use "r2" or "b2" for deployed storage, or "local" for development.`
    )
  }

  return storageProvider
}
