
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  HeadObjectCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { StorageProvider, StorageFile } from './StorageProvider'

function required(name: string): string {
  const value = process.env[name]

  if (!value) {
    throw new Error(`${name} belum diatur di environment variables`)
  }

  return value
}

function validateKey(key: string): string {
  if (
    !key ||
    key.startsWith('/') ||
    key.includes('\\') ||
    key.split('/').some(
      (part) => !part || part === '.' || part === '..'
    )
  ) {
    throw new Error('Invalid storage key')
  }

  return key
}

function validatePrefix(prefix: string): string {
  const normalized = prefix.replace(/\/+$/, '')
  return `${validateKey(normalized)}/`
}

function storageUrl(key: string): string {
  return `/api/storage/${validateKey(key)
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`
}

export class B2StorageProvider implements StorageProvider {
  private client: S3Client
  private bucket: string

  constructor() {
    const endpoint = required('B2_ENDPOINT')
    const region = required('B2_REGION')

    this.bucket = required('B2_BUCKET_NAME')

    this.client = new S3Client({
      region,
      endpoint: endpoint.startsWith('http')
        ? endpoint
        : `https://${endpoint}`,
      forcePathStyle: true,
      credentials: {
        accessKeyId: required('B2_KEY_ID'),
        secretAccessKey: required('B2_APPLICATION_KEY'),
      },
    })
  }

  async upload(
    key: string,
    data: Buffer,
    mimeType: string
  ): Promise<string> {
    const safeKey = validateKey(key)

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
        Body: data,
        ContentType: mimeType,
      })
    )

    return storageUrl(safeKey)
  }

  async getUrl(
    key: string,
    signed = false
  ): Promise<string> {
    const safeKey = validateKey(key)

    return signed
      ? this.getSignedUrl(safeKey)
      : storageUrl(safeKey)
  }

  async getSignedUrl(
    key: string,
    expiresIn = 300
  ): Promise<string> {
    const safeKey = validateKey(key)

    const duration = Math.min(
      Math.max(Math.floor(expiresIn), 1),
      3600
    )

    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
      }),
      { expiresIn: duration }
    )
  }

  async exists(key: string): Promise<boolean> {
    const safeKey = validateKey(key)
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: safeKey,
        })
      )
      return true
    } catch (error) {
      const details = error as { name?: string; $metadata?: { httpStatusCode?: number } }
      if (
        details.name === 'NotFound' ||
        details.name === 'NoSuchKey' ||
        details.$metadata?.httpStatusCode === 404
      ) {
        return false
      }
      throw error
    }
  }

  async delete(key: string): Promise<void> {
    const safeKey = validateKey(key)

    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
      })
    )
  }

  async list(prefix: string): Promise<StorageFile[]> {
    const safePrefix = validatePrefix(prefix)
    const files: StorageFile[] = []
    let continuationToken: string | undefined

    do {
      const result = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: safePrefix,
          ContinuationToken: continuationToken,
          MaxKeys: 1000,
        })
      )

      for (const item of result.Contents ?? []) {
        if (!item.Key || item.Key.endsWith('/')) continue

        files.push({
          key: item.Key,
          lastModified: item.LastModified ?? null,
          size: item.Size ?? null,
        })
      }

      continuationToken = result.IsTruncated
        ? result.NextContinuationToken
        : undefined
    } while (continuationToken)

    return files
  }
}
    
