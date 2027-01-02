
import 'server-only'

import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

type StorageConfig = {
  client: S3Client
  bucket: string
}

type MediaKind = 'IMAGE' | 'GIF' | 'VIDEO'

let storageConfig: StorageConfig | null = null

function required(name: string): string {
  const value = process.env[name]?.trim()

  if (!value) {
    throw new Error(`${name} belum dikonfigurasi`)
  }

  return value
}

function getConfig(): StorageConfig {
  if (storageConfig) return storageConfig

  const provider = (process.env.STORAGE_PROVIDER || '').toLowerCase()

  if (provider === 'r2') {
    const accountId = required('R2_ACCOUNT_ID')
    const accessKeyId = required('R2_ACCESS_KEY_ID')
    const secretAccessKey = required('R2_SECRET_ACCESS_KEY')

    storageConfig = {
      client: new S3Client({
        region: 'auto',
        endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      }),
      bucket: process.env.R2_BUCKET_NAME || 'ellaria',
    }

    return storageConfig
  }

  if (provider === 'b2') {
    const endpoint = required('B2_ENDPOINT')
    const region = required('B2_REGION')

    storageConfig = {
      client: new S3Client({
        region,
        endpoint: endpoint.startsWith('http')
          ? endpoint
          : `https://${endpoint}`,
        forcePathStyle: true,
        credentials: {
          accessKeyId: required('B2_KEY_ID'),
          secretAccessKey: required('B2_APPLICATION_KEY'),
        },
      }),
      bucket: required('B2_BUCKET_NAME'),
    }

    return storageConfig
  }

  throw new Error(
    'Upload DM membutuhkan STORAGE_PROVIDER r2 atau b2'
  )
}

function validateKey(key: string): string {
  if (
    !key ||
    !key.startsWith('dm/') ||
    key.startsWith('/') ||
    key.includes('\\') ||
    key.split('/').some(
      (part) => !part || part === '.' || part === '..'
    )
  ) {
    throw new Error('Storage key DM tidak valid')
  }

  return key
}

function detectMedia(
  bytes: Uint8Array
): MediaKind | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return 'IMAGE'
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'IMAGE'
  }

  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  ) {
    return 'IMAGE'
  }

  if (
    bytes.length >= 6 &&
    (
      String.fromCharCode(...bytes.slice(0, 6)) === 'GIF87a' ||
      String.fromCharCode(...bytes.slice(0, 6)) === 'GIF89a'
    )
  ) {
    return 'GIF'
  }

  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp'
  ) {
    return 'VIDEO'
  }

  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return 'VIDEO'
  }

  return null
}

export async function createDirectMessageUploadUrl(
  key: string,
  mimeType: string
) {
  const safeKey = validateKey(key)
  const { client, bucket } = getConfig()

  const allowedTypes = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/webm',
  ])

  if (!allowedTypes.has(mimeType)) {
    throw new Error('Format media tidak didukung')
  }

  const uploadUrl = await getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: bucket,
      Key: safeKey,
      ContentType: mimeType,
    }),
    { expiresIn: 300 }
  )

  return {
    uploadUrl,
    storageKey: safeKey,
    expiresIn: 300,
  }
}

export async function verifyDirectMessageUpload(
  key: string,
  expectedMimeType: string,
  maxSize: number
) {
  const safeKey = validateKey(key)
  const { client, bucket } = getConfig()

  const head = await client.send(
    new HeadObjectCommand({
      Bucket: bucket,
      Key: safeKey,
    })
  )

  const size = head.ContentLength ?? 0

  if (size <= 0 || size > maxSize) {
    throw new Error('Ukuran media tidak valid')
  }

  if (head.ContentType !== expectedMimeType) {
    throw new Error('Tipe media tidak sesuai')
  }

  const sample = await client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: safeKey,
      Range: 'bytes=0-31',
    })
  )

  if (!sample.Body) {
    throw new Error('File media tidak dapat diperiksa')
  }

  const bytes = await sample.Body.transformToByteArray()
  const detected = detectMedia(bytes)

  const expectedKind: MediaKind | null =
    expectedMimeType === 'image/gif'
      ? 'GIF'
      : expectedMimeType.startsWith('image/')
        ? 'IMAGE'
        : expectedMimeType.startsWith('video/')
          ? 'VIDEO'
          : null

  if (!detected || detected !== expectedKind) {
    throw new Error('Isi file tidak cocok dengan format media')
  }

  return {
    size,
    type: detected,
    mimeType: expectedMimeType,
  }
}

export async function deleteDirectMessageUpload(key: string) {
  const safeKey = validateKey(key)
  const { client, bucket } = getConfig()

  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: safeKey,
    })
  )
}

export async function getDirectMessageSignedUrl(
  key: string,
  expiresIn = 300
) {
  const safeKey = validateKey(key)
  const { client, bucket } = getConfig()

  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: bucket,
      Key: safeKey,
    }),
    {
      expiresIn: Math.min(Math.max(expiresIn, 1), 3600),
    }
  )
}
    
