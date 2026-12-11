import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { StorageProvider } from './StorageProvider'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} belum diatur di environment variables`)
  return value
}

function storageUrl(key: string): string {
  return `/api/storage/${key.split('/').map(encodeURIComponent).join('/')}`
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
      endpoint: endpoint.startsWith('http') ? endpoint : `https://${endpoint}`,
      forcePathStyle: true,
      credentials: {
        accessKeyId: required('B2_KEY_ID'),
        secretAccessKey: required('B2_APPLICATION_KEY'),
      },
    })
  }

  async upload(key: string, data: Buffer, mimeType: string): Promise<string> {
    await this.client.send(new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      Body: data,
      ContentType: mimeType,
    }))
    return storageUrl(key)
  }

  async getUrl(key: string, signed = false): Promise<string> {
    return signed ? this.getSignedUrl(key) : storageUrl(key)
  }

  async getSignedUrl(key: string, expiresIn = 300): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      { expiresIn },
    )
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({
      Bucket: this.bucket,
      Key: key,
    }))
  }
}
