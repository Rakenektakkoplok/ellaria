import { getCloudflareContext } from '@opennextjs/cloudflare'

type ImageTransform = {
  transform(options: { rotate?: number }): ImageTransform
  draw(overlay: ImageTransform, options?: {
    repeat?: boolean
    opacity?: number
    left?: number
    right?: number
    top?: number
    bottom?: number
  }): ImageTransform
  output(options: { format: string; anim?: boolean }): { response(): Promise<Response> }
}

type CloudflareImagesBinding = {
  info(input: ArrayBuffer | ArrayBufferView): Promise<{ width?: number; height?: number; format?: string }>
  input(input: ArrayBuffer | ArrayBufferView): ImageTransform
  text(text: string, options: { color: string; size: number }): ImageTransform
}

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

function outputMimeType(format?: string) {
  switch (format?.toLowerCase()) {
    case 'jpeg':
    case 'jpg': return 'image/jpeg'
    case 'png': return 'image/png'
    case 'webp': return 'image/webp'
    case 'avif': return 'image/avif'
    case 'gif': return 'image/webp'
    default: return 'image/webp'
  }
}

async function applyCloudflareWatermark(
  imageBuffer: Buffer,
  label: string,
  timestamp: number,
): Promise<Buffer> {
  const context = await getCloudflareContext({ async: true })
  const images = (context.env as unknown as { IMAGES?: CloudflareImagesBinding }).IMAGES
  if (!images) throw new Error('Cloudflare Images binding is unavailable.')

  const bytes = new Uint8Array(imageBuffer)
  const metadata = await images.info(bytes)
  if (!metadata.width || !metadata.height) return imageBuffer

  const fontSize = Math.max(13, Math.min(25, Math.floor(metadata.width / 34)))
  const watermarkText = images.text(label, { color: '#ffffff', size: fontSize })
    .transform({ rotate: 336 })
  const footerText = images.text(label, { color: '#ffffff', size: fontSize })

  const mimeType = outputMimeType(metadata.format)
  const response = await images.input(bytes)
    .draw(watermarkText, { repeat: true, opacity: 0.21 })
    .draw(footerText, {
      left: Math.floor(metadata.width * 0.03),
      bottom: Math.floor(metadata.height * 0.03),
      opacity: 0.55,
    })
    .output({ format: mimeType, anim: metadata.format?.toLowerCase() === 'gif' })
    .response()

  if (!response.ok) throw new Error('Cloudflare Images watermark transformation failed.')
  return Buffer.from(await response.arrayBuffer())
}

async function applyNodeWatermark(
  imageBuffer: Buffer,
  label: string,
): Promise<Buffer> {
  const sharp = (await import('sharp')).default
  const image = sharp(imageBuffer, { failOn: 'none' })
  const metadata = await image.metadata()
  const width = metadata.width ?? 0
  const height = metadata.height ?? 0
  if (!width || !height) return imageBuffer

  const escapedLabel = escapeXml(label)
  const fontSize = Math.max(13, Math.min(25, Math.floor(width / 34)))
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <pattern id="ellaria-watermark" width="460" height="260" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
        <text x="12" y="70" fill="#ffffff" fill-opacity="0.23" font-family="Arial, sans-serif" font-size="${fontSize}" font-weight="700">${escapedLabel}</text>
        <text x="180" y="205" fill="#ffffff" fill-opacity="0.19" font-family="Arial, sans-serif" font-size="${fontSize}" font-weight="700">${escapedLabel}</text>
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#ellaria-watermark)"/>
    <text x="3%" y="97%" fill="#ffffff" fill-opacity="0.55" font-family="Arial, sans-serif" font-size="${fontSize}" font-weight="700">${escapedLabel}</text>
  </svg>`

  return image.composite([{ input: Buffer.from(svg), blend: 'over' }]).toBuffer()
}

export class WatermarkService {
  static generateWatermarkText(userId: string, username: string, timestamp: number): string {
    const date = new Date(timestamp).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })
    const fingerprint = userId.slice(-6).toUpperCase()
    return `ELLARIA | ${username} | ${fingerprint} | ${date}`
  }

  static async applyWatermark(
    imageBuffer: Buffer,
    userId: string,
    username: string,
    timestamp: number,
  ): Promise<Buffer> {
    const label = this.generateWatermarkText(userId, username, timestamp)

    try {
      return await applyCloudflareWatermark(imageBuffer, label, timestamp)
    } catch (error) {
      const isNodeRuntime =
        process.env.VERCEL === '1' ||
        process.env.VERCEL === 'true' ||
        process.env.NETLIFY === 'true' ||
        process.env.NODE_ENV === 'development'
      if (!isNodeRuntime) throw error
      return applyNodeWatermark(imageBuffer, label)
    }
  }
}
