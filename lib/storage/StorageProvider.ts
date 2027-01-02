export interface StorageFile {
  key: string
  lastModified: Date | null
  size: number | null
}

export interface StorageProvider {
  upload(key: string, data: Buffer, mimeType: string): Promise<string>
  getUrl(key: string, signed?: boolean): Promise<string>
  delete(key: string): Promise<void>
  exists(key: string): Promise<boolean>
  getSignedUrl(key: string, expiresIn?: number): Promise<string>

  readPrivateFile?(key: string): Promise<Buffer>
  readObject?(key: string): Promise<Buffer>
  read?(key: string): Promise<Buffer>
  readPrivateFile?(key: string): Promise<Buffer>
  list?(prefix: string): Promise<StorageFile[]>
}
