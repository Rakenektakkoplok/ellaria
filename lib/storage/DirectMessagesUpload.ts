import 'server-only'
import { getCloudflareContext } from '@opennextjs/cloudflare'

type R2Config = {
  accountId: string
  accessKeyId: string
  secretAccessKey: string
  bucket: string
}

type MediaKind = 'IMAGE' | 'GIF' | 'VIDEO'

function required(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`${name} belum dikonfigurasi`)
  return value
}

function validateKey(key: string): string {
  if (!key || !key.startsWith('dm/') || key.startsWith('/') || key.includes('\\') ||
    key.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new Error('Storage key DM tidak valid')
  }
  return key
}

function getR2Config(): R2Config {
  if ((process.env.STORAGE_PROVIDER || '').trim().toLowerCase() !== 'r2') {
    throw new Error('Direct Message Worker storage membutuhkan STORAGE_PROVIDER=r2')
  }
  return {
    accountId: required('R2_ACCOUNT_ID'),
    accessKeyId: required('R2_ACCESS_KEY_ID'),
    secretAccessKey: required('R2_SECRET_ACCESS_KEY'),
    bucket: process.env.R2_BUCKET_NAME?.trim() || 'ellaria',
  }
}

function encodeRfc3986(value: string) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}

function encodeKey(key: string) {
  return key.split('/').map(encodeRfc3986).join('/')
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function sha256(value: string) {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))))
}

async function hmac(key: Uint8Array, value: string) {
  const cryptoKey = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(value)))
}

function getSigningDate() {
  const now = new Date()
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  return { amzDate: iso, dateStamp: iso.slice(0, 8) }
}

async function deriveSigningKey(secret: string, dateStamp: string) {
  const dateKey = await hmac(new TextEncoder().encode(`AWS4${secret}`), dateStamp)
  const regionKey = await hmac(dateKey, 'auto')
  const serviceKey = await hmac(regionKey, 's3')
  return hmac(serviceKey, 'aws4_request')
}

function getObjectUrl(config: R2Config, key: string) {
  const host = `${config.bucket}.${config.accountId}.r2.cloudflarestorage.com`
  const uri = `/${encodeKey(validateKey(key))}`
  return { host, uri, url: `https://${host}${uri}` }
}

async function createPresignedUrl(
  method: 'GET' | 'PUT',
  key: string,
  expiresIn: number,
  contentType?: string,
) {
  const config = getR2Config()
  const { host, uri, url } = getObjectUrl(config, key)
  const { amzDate, dateStamp } = getSigningDate()
  const scope = `${dateStamp}/auto/s3/aws4_request`
  const signedHeaders = contentType ? 'content-type;host' : 'host'
  const query: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${config.accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(Math.min(Math.max(expiresIn, 1), 3600)),
    'X-Amz-SignedHeaders': signedHeaders,
  }
  const canonicalQuery = Object.keys(query).sort().map((name) =>
    `${encodeRfc3986(name)}=${encodeRfc3986(query[name])}`,
  ).join('&')
  const canonicalHeaders = contentType
    ? `content-type:${contentType}\nhost:${host}\n`
    : `host:${host}\n`
  const canonicalRequest = [method, uri, canonicalQuery, canonicalHeaders, signedHeaders, 'UNSIGNED-PAYLOAD'].join('\n')
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256(canonicalRequest)].join('\n')
  const signingKey = await deriveSigningKey(config.secretAccessKey, dateStamp)
  const signature = toHex(await hmac(signingKey, stringToSign))
  return `${url}?${canonicalQuery}&X-Amz-Signature=${signature}`
}

async function signedR2Request(method: 'HEAD' | 'GET' | 'DELETE', key: string, range?: string) {
  const config = getR2Config()
  const { host, uri, url } = getObjectUrl(config, key)
  const { amzDate, dateStamp } = getSigningDate()
  const payloadHash = await sha256('')
  const headers: Record<string, string> = {
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  }
  if (range) headers.Range = range
  const canonicalHeaderLines = [`host:${host}`]
  if (range) canonicalHeaderLines.push(`range:${range}`)
  canonicalHeaderLines.push(`x-amz-content-sha256:${payloadHash}`, `x-amz-date:${amzDate}`)
  const signedHeaders = range
    ? 'host;range;x-amz-content-sha256;x-amz-date'
    : 'host;x-amz-content-sha256;x-amz-date'
  const scope = `${dateStamp}/auto/s3/aws4_request`
  const canonicalRequest = [method, uri, '', `${canonicalHeaderLines.join('\n')}\n`, signedHeaders, payloadHash].join('\n')
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256(canonicalRequest)].join('\n')
  const signingKey = await deriveSigningKey(config.secretAccessKey, dateStamp)
  const signature = toHex(await hmac(signingKey, stringToSign))
  headers.Authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
  return fetch(url, { method, headers, cache: 'no-store' })
}

function detectMedia(bytes: Uint8Array): MediaKind | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'IMAGE'
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'IMAGE'
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'IMAGE'
  if (bytes.length >= 6 && (String.fromCharCode(...bytes.slice(0, 6)) === 'GIF87a' ||
    String.fromCharCode(...bytes.slice(0, 6)) === 'GIF89a')) return 'GIF'
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp') return 'VIDEO'
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'VIDEO'
  return null
}

async function isWorkerR2Runtime() {
  try {
    getCloudflareContext()
    if ((process.env.STORAGE_PROVIDER || '').trim().toLowerCase() === 'r2') return true
    if (process.env.NODE_ENV === 'development') return false
    return true
  } catch {
    return false
  }
}

async function withProvider<T>(worker: () => Promise<T>, node: (module: typeof import('./DirectMessagesUploadNode')) => Promise<T>): Promise<T> {
  if (await isWorkerR2Runtime()) return worker()
  return node(await import('./DirectMessagesUploadNode'))
}

export async function createDirectMessageUploadUrl(key: string, mimeType: string) {
  return withProvider(async () => {
    const safeKey = validateKey(key)
    const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'])
    if (!allowedTypes.has(mimeType)) throw new Error('Format media tidak didukung')
    return {
      uploadUrl: await createPresignedUrl('PUT', safeKey, 300, mimeType),
      storageKey: safeKey,
      expiresIn: 300,
    }
  }, (node) => node.createDirectMessageUploadUrl(key, mimeType))
}

export async function verifyDirectMessageUpload(key: string, expectedMimeType: string, maxSize: number) {
  return withProvider(async () => {
    const safeKey = validateKey(key)
    const head = await signedR2Request('HEAD', safeKey)
    if (!head.ok) throw new Error('File media tidak ditemukan')
    const size = Number(head.headers.get('content-length') || 0)
    if (size <= 0 || size > maxSize) throw new Error('Ukuran media tidak valid')
    if (head.headers.get('content-type') !== expectedMimeType) throw new Error('Tipe media tidak sesuai')
    const sample = await signedR2Request('GET', safeKey, 'bytes=0-31')
    if (!sample.ok) throw new Error('File media tidak dapat diperiksa')
    const detected = detectMedia(new Uint8Array(await sample.arrayBuffer()))
    const expectedKind: MediaKind | null = expectedMimeType === 'image/gif' ? 'GIF' :
      expectedMimeType.startsWith('image/') ? 'IMAGE' : expectedMimeType.startsWith('video/') ? 'VIDEO' : null
    if (!detected || detected !== expectedKind) throw new Error('Isi file tidak cocok dengan format media')
    return { size, type: detected, mimeType: expectedMimeType }
  }, (node) => node.verifyDirectMessageUpload(key, expectedMimeType, maxSize))
}

export async function deleteDirectMessageUpload(key: string) {
  return withProvider(async () => {
    const response = await signedR2Request('DELETE', validateKey(key))
    if (!response.ok && response.status !== 404) throw new Error('Gagal menghapus media DM')
  }, (node) => node.deleteDirectMessageUpload(key))
}

export async function getDirectMessageSignedUrl(key: string, expiresIn = 300) {
  return withProvider(
    () => createPresignedUrl('GET', validateKey(key), Math.min(Math.max(expiresIn, 1), 3600)),
    (node) => node.getDirectMessageSignedUrl(key, expiresIn),
  )
}
