import type { StorageProvider } from './StorageProvider'
import { LocalStorageProvider } from './LocalStorage'
import { R2StorageProvider } from './R2Storage'
import { B2StorageProvider } from './B2Storage'

let storageProvider: StorageProvider | undefined

export function getStorageProvider(): StorageProvider {
  if (storageProvider) return storageProvider

  const provider = (process.env.STORAGE_PROVIDER || 'local').toLowerCase()

  if (provider === 'b2') {
    // Jangan fallback diam-diam ke penyimpanan lokal Vercel jika B2 salah konfigurasi.
    storageProvider = new B2StorageProvider()
  } else if (provider === 'r2') {
    storageProvider = new R2StorageProvider()
  } else {
    storageProvider = new LocalStorageProvider()
  }

  return storageProvider
}
