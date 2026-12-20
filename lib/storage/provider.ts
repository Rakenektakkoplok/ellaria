import type { StorageProvider } from './StorageProvider'
import { LocalStorageProvider } from './LocalStorage'
import { R2StorageProvider } from './R2Storage'
import { B2StorageProvider } from './B2Storage'

let storageProvider: StorageProvider | undefined

export function getStorageProvider(): StorageProvider {
  if (storageProvider) return storageProvider

  const configuredProvider = process.env.STORAGE_PROVIDER?.trim().toLowerCase()

  // Netlify Functions do not provide persistent writable local storage.
  // Keep the local provider as the development default, but require an
  // explicit remote provider in deployed Netlify environments.
  if (!configuredProvider && process.env.NETLIFY === 'true') {
    throw new Error(
      'STORAGE_PROVIDER must be configured as "r2" or "b2" on Netlify. Local storage is not persistent in Netlify Functions.'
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
