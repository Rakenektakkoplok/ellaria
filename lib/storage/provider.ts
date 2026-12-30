import type { StorageProvider } from './StorageProvider'
import { LocalStorageProvider } from './LocalStorage'
import { R2StorageProvider } from './R2Storage'
import { B2StorageProvider } from './B2Storage'

let storageProvider: StorageProvider | undefined

export function getStorageProvider(): StorageProvider {
  if (storageProvider) return storageProvider

  const configuredProvider = process.env.STORAGE_PROVIDER?.trim().toLowerCase()
  const isDeployedEnvironment =
    process.env.NETLIFY === 'true' ||
    process.env.VERCEL === '1' ||
    process.env.VERCEL === 'true'

  // Serverless deployments do not provide persistent writable local storage.
  // Require an explicit remote provider instead of silently falling back to
  // an ephemeral filesystem that can lose uploaded files between instances.
  if (!configuredProvider && isDeployedEnvironment) {
    throw new Error(
      'STORAGE_PROVIDER must be configured as "r2" or "b2" in deployed environments. Local storage is only supported for development.'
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
