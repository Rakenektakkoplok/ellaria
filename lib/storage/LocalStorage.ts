
import { StorageProvider, StorageFile } from './StorageProvider'
import fs from 'fs'
import path from 'path'
import { promisify } from 'util'

const mkdir = promisify(fs.mkdir)
const writeFile = promisify(fs.writeFile)
const unlink = promisify(fs.unlink)
const readFile = promisify(fs.readFile)

export class LocalStorageProvider implements StorageProvider {
  private baseDir: string
  private privateDir: string
  private baseUrl: string

  constructor() {
    this.baseDir = path.join(process.cwd(), 'public', 'uploads')
    this.privateDir = path.join(process.cwd(), '.private-uploads')
    this.baseUrl = '/uploads'

    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true })
    }

    if (!fs.existsSync(this.privateDir)) {
      fs.mkdirSync(this.privateDir, { recursive: true })
    }
  }

  private validateKey(key: string): string {
    if (
      !key ||
      key.startsWith('/') ||
      key.includes('\\') ||
      key.includes('\0') ||
      key.split('/').some(
        (part) => !part || part === '.' || part === '..'
      )
    ) {
      throw new Error('Invalid storage key')
    }

    return key
  }

  private resolvePath(baseDir: string, key: string): string {
    const safeKey = this.validateKey(key)
    const fullPath = path.resolve(baseDir, safeKey)
    const rootPath = path.resolve(baseDir)

    if (!fullPath.startsWith(rootPath + path.sep)) {
      throw new Error('Invalid storage path')
    }

    return fullPath
  }

  private isPrivateKey(key: string): boolean {
    return (
      key.startsWith('proofs/') ||
      key.startsWith('chapters/')
    )
  }

  private storageUrl(key: string): string {
    const safeKey = this.validateKey(key)

    return `/api/storage/${safeKey
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`
  }

  private publicUrl(key: string): string {
    const safeKey = this.validateKey(key)

    return `${this.baseUrl}/${safeKey
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`
  }

  async upload(
    key: string,
    data: Buffer,
    mimeType: string
  ): Promise<string> {
    const safeKey = this.validateKey(key)
    const isPrivate = this.isPrivateKey(safeKey)

    const fullPath = this.resolvePath(
      isPrivate ? this.privateDir : this.baseDir,
      safeKey
    )

    const dir = path.dirname(fullPath)

    if (!fs.existsSync(dir)) {
      await mkdir(dir, { recursive: true })
    }

    await writeFile(fullPath, data)

    return isPrivate
      ? this.storageUrl(safeKey)
      : this.publicUrl(safeKey)
  }

  async getUrl(
    key: string,
    signed = false
  ): Promise<string> {
    const safeKey = this.validateKey(key)

    if (this.isPrivateKey(safeKey) || signed) {
      return this.storageUrl(safeKey)
    }

    return this.publicUrl(safeKey)
  }

  async getSignedUrl(
    key: string,
    expiresIn?: number
  ): Promise<string> {
    const safeKey = this.validateKey(key)

    if (this.isPrivateKey(safeKey)) {
      return this.storageUrl(safeKey)
    }

    return this.publicUrl(safeKey)
  }

  async readObject(key: string): Promise<Buffer> {
    const safeKey = this.validateKey(key)
    const isPrivate = this.isPrivateKey(safeKey)
    const fullPath = this.resolvePath(
      isPrivate ? this.privateDir : this.baseDir,
      safeKey
    )
    return readFile(fullPath)
  }

  async read(key: string): Promise<Buffer> {
    const safeKey = this.validateKey(key)
    const baseDir = this.isPrivateKey(safeKey) ? this.privateDir : this.baseDir
    return readFile(this.resolvePath(baseDir, safeKey))
  }

  async readPrivateFile(key: string): Promise<Buffer> {
    const safeKey = this.validateKey(key)
    if (!this.isPrivateKey(safeKey)) throw new Error('Private file access denied')
    return this.read(safeKey)
  }

  async exists(key: string): Promise<boolean> {
    const safeKey = this.validateKey(key)
    const isPrivate = this.isPrivateKey(safeKey)
    const fullPath = this.resolvePath(
      isPrivate ? this.privateDir : this.baseDir,
      safeKey
    )

    try {
      const stats = await fs.promises.stat(fullPath)
      return stats.isFile()
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'ENOENT' || code === 'ENOTDIR') return false
      throw error
    }
  }

  async delete(key: string): Promise<void> {
    const safeKey = this.validateKey(key)
    const isPrivate = this.isPrivateKey(safeKey)

    const fullPath = this.resolvePath(
      isPrivate ? this.privateDir : this.baseDir,
      safeKey
    )

    if (fs.existsSync(fullPath)) {
      await unlink(fullPath)
    }
  }

  async list(prefix: string): Promise<StorageFile[]> {
    const normalized = prefix.replace(/\/+$/, '')
    const safePrefix = this.validateKey(normalized)
    const isPrivate = this.isPrivateKey(`${safePrefix}/`)

    const rootDir = isPrivate
      ? this.privateDir
      : this.baseDir

    const startPath = this.resolvePath(
      rootDir,
      safePrefix
    )

    const files: StorageFile[] = []

    const walk = async (
      directory: string
    ): Promise<void> => {
      let entries: fs.Dirent[]

      try {
        entries = await fs.promises.readdir(
          directory,
          { withFileTypes: true }
        )
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code

        if (code === 'ENOENT') return
        throw error
      }

      for (const entry of entries) {
        const fullPath = path.join(directory, entry.name)

        if (entry.isSymbolicLink()) continue

        if (entry.isDirectory()) {
          await walk(fullPath)
          continue
        }

        if (!entry.isFile()) continue

        const relativePath = path.relative(
          rootDir,
          fullPath
        ).split(path.sep).join('/')

        const stats = await fs.promises.stat(fullPath)

        files.push({
          key: relativePath,
          lastModified: stats.mtime,
          size: stats.size,
        })
      }
    }

    await walk(startPath)

    return files
  }
}
    
