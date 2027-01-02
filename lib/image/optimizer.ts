import { getCloudflareContext } from '@opennextjs/cloudflare'

type ImageTransform = {
  transform(options: { width?: number; height?: number; fit?: 'scale-down'; quality?: number }): ImageTransform
  output(options: { format: string; quality?: number }): Promise<{ response(): Response }>
}

type CloudflareImagesBinding = {
  input(input: ArrayBuffer | ArrayBufferView): ImageTransform
  info(input: ArrayBuffer | ArrayBufferView): Promise<{
    width?: number
    height?: number
    format?: string
    fileSize?: number
  }>
}

function isNodeRuntime() {
  return process.env.VERCEL === '1' ||
    process.env.VERCEL === 'true' ||
    process.env.NETLIFY === 'true' ||
    process.env.NODE_ENV === 'development'
}

async function getWorkerImages(): Promise<CloudflareImagesBinding | null> {
  try {
    const context = getCloudflareContext()
    return (context.env as unknown as { IMAGES?: CloudflareImagesBinding }).IMAGES ?? null
  } catch {
    return null
  }
}

function getOutputFormat(format: 'webp' | 'jpeg' | 'png') {
  return format === 'jpeg' ? 'image/jpeg' : `image/${format}`
}

export class ImageOptimizer {
  static async optimize(
    buffer: Buffer,
    options?: {
      width?: number
      height?: number
      quality?: number
      format?: 'webp' | 'jpeg' | 'png'
    }
  ): Promise<Buffer> {
    const { width, height, quality = 80, format = 'webp' } = options || {}
    const images = await getWorkerImages()

    if (images) {
      let image = images.input(new Uint8Array(buffer))
      if (width || height) {
        image = image.transform({ width, height, fit: 'scale-down' })
      }
      const result = await image.output({ format: getOutputFormat(format), quality })
      const response = result.response()
      if (!response.ok) throw new Error('Cloudflare Images optimization failed.')
      return Buffer.from(await response.arrayBuffer())
    }

    if (!isNodeRuntime()) {
      throw new Error('Cloudflare Images request context is unavailable for image optimization.')
    }

    const sharp = (await import('sharp')).default
    let image = sharp(buffer)
    if (width || height) {
      image = image.resize(width, height, { fit: 'inside', withoutEnlargement: true })
    }
    if (format === 'webp') image = image.webp({ quality })
    else if (format === 'jpeg') image = image.jpeg({ quality })
    else image = image.png({ quality })
    return image.toBuffer()
  }

  static async getMetadata(buffer: Buffer) {
    const images = await getWorkerImages()
    if (images) return images.info(new Uint8Array(buffer))

    if (!isNodeRuntime()) {
      throw new Error('Cloudflare Images request context is unavailable for image metadata.')
    }

    const sharp = (await import('sharp')).default
    return sharp(buffer).metadata()
  }

  static async isImage(buffer: Buffer): Promise<boolean> {
    try {
      const metadata = await this.getMetadata(buffer)
      return Boolean(metadata.width && metadata.height)
    } catch {
      return false
    }
  }
}
