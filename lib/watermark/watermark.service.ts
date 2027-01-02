import { getCloudflareContext } from '@opennextjs/cloudflare'

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (character) => {
    const entities: Record<string, string> = {
      '<': '&lt;',
      '>': '&gt;',
      '&': '&amp;',
      '"': '&quot;',
      "'": '&apos;',
    }
    return entities[character]
  })
}

function getImageFormat(buffer: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif' {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg'
  }
  if (buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png'
  }
  if (buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp'
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 4, 12).includes('avif')) return 'image/avif'
  if (buffer.length >= 6 && (buffer.toString('ascii', 0, 6) === 'GIF87a' || buffer.toString('ascii', 0, 6) === 'GIF89a')) return 'image/webp'
  throw new Error('Format gambar chapter tidak didukung untuk watermark.')
}

type ImagesTextHandle = unknown
type ImagesHandle = {
  draw(overlay: ImagesTextHandle, options?: { repeat?: boolean; opacity?: number; bottom?: number; left?: number }): ImagesHandle
  output(options: { format: string; quality?: number; anim?: boolean }): Promise<{ response(): Response }>
}
type ImagesBinding = {
  input(input: ArrayBuffer | ArrayBufferView): ImagesHandle
  info(input: ArrayBuffer | ArrayBufferView): Promise<{ width: number | null; height: number | null; format: string; fileSize: number }>
  text(content: string, options: { color: string; size: number }): ImagesTextHandle
}

function getImageFormatFromKey(key: string): string {
  const extension = key.split('.').pop()?.toLowerCase()
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg'
  if (extension === 'png') return 'image/png'
  if (extension === 'webp') return 'image/webp'
  if (extension === 'avif') return 'image/avif'
  return 'application/octet-stream'
}

export class WatermarkService {
  static getOutputMimeType(key: string): string {
    return key.toLowerCase().endsWith('.gif') ? 'image/webp' : getImageFormatFromKey(key)
  }

  static getOutputMimeTypeFromBuffer(buffer: Buffer): string {
    return getImageFormat(buffer)
  }

  static generateWatermarkText(userId: string, username: string, timestamp: number): string {
    const date = new Date(timestamp).toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
    })
    const fingerprint = userId.slice(-6).toUpperCase()
    return `ELLARIA | ${username} | ${fingerprint} | ${date}`
  }

  static async applyWatermark(
    imageBuffer: Buffer,
    userId: string,
    username: string,
    timestamp: number
  ): Promise<Buffer> {
    let cloudflareContext: ReturnType<typeof getCloudflareContext> | null = null
    try {
      cloudflareContext = getCloudflareContext()
    } catch {
      cloudflareContext = null
    }

    const isNodeRuntime =
      process.env.VERCEL === '1' ||
      process.env.VERCEL === 'true' ||
      process.env.NETLIFY === 'true' ||
      process.env.NODE_ENV === 'development'
    if (!cloudflareContext && !isNodeRuntime) {
      throw new Error('Cloudflare Images request context is unavailable for chapter watermarking.')
    }

    const label = this.generateWatermarkText(userId, username, timestamp)
    if (cloudflareContext) {
      const binding = (cloudflareContext.env as unknown as { IMAGES?: ImagesBinding }).IMAGES
      if (!binding) {
        // Never return unwatermarked chapter pages on a Worker if the binding
        // is missing: that would silently weaken the content-protection rule.
        throw new Error('Cloudflare Images binding IMAGES is unavailable for chapter watermarking.')
      }
      const format = getImageFormat(imageBuffer)
      const metadata = await binding.info(new Uint8Array(imageBuffer))
      if (!metadata.width || !metadata.height) return imageBuffer
      const fontSize = Math.max(13, Math.min(25, Math.floor(metadata.width / 34)))
      const repeatedText = binding.text(label, { color: '#ffffff', size: fontSize })
      const cornerText = binding.text(label, { color: '#ffffff', size: fontSize })
      const result = await binding.input(new Uint8Array(imageBuffer))
        .draw(repeatedText, { repeat: true, opacity: 0.23 })
        .draw(cornerText, { bottom: 3, left: 3, opacity: 0.55 })
        .output({ format, quality: 90, anim: metadata.format.toLowerCase() === 'gif' })
      const response = result.response()
      if (!response.ok) throw new Error('Cloudflare Images watermark processing failed.')
      return Buffer.from(await response.arrayBuffer())
    }

    // Native Sharp is loaded only on Node/Vercel. Worker requests must use
    // the Images binding above, preserving watermark enforcement.
    const { default: sharp } = await import('sharp')
    const image = sharp(imageBuffer, { failOn: 'none' })
    const metadata = await image.metadata()
    const width = metadata.width ?? 0
    const height = metadata.height ?? 0

    if (!width || !height) return imageBuffer

    const safeLabel = escapeXml(label)
    const fontSize = Math.max(13, Math.min(25, Math.floor(width / 34)))
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs>
        <pattern id="ellaria-watermark" width="460" height="260" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
          <text x="12" y="70" fill="#ffffff" fill-opacity="0.23" font-family="Arial, sans-serif" font-size="${fontSize}" font-weight="700">${safeLabel}</text>
          <text x="180" y="205" fill="#ffffff" fill-opacity="0.19" font-family="Arial, sans-serif" font-size="${fontSize}" font-weight="700">${safeLabel}</text>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#ellaria-watermark)"/>
      <text x="3%" y="97%" fill="#ffffff" fill-opacity="0.55" font-family="Arial, sans-serif" font-size="${fontSize}" font-weight="700">${safeLabel}</text>
    </svg>`

    const watermarked = image.composite([{ input: Buffer.from(svg), blend: 'over' }])
    if (getImageFormat(imageBuffer) === 'image/webp') {
      return watermarked.webp({ quality: 90, animated: Boolean(metadata.pages && metadata.pages > 1) }).toBuffer()
    }
    return watermarked.toBuffer()
  }
}
