import sharp from 'sharp'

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

export class WatermarkService {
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
    const image = sharp(imageBuffer, { failOn: 'none' })
    const metadata = await image.metadata()
    const width = metadata.width ?? 0
    const height = metadata.height ?? 0

    if (!width || !height) return imageBuffer

    const label = escapeXml(
      this.generateWatermarkText(userId, username, timestamp)
    )
    const fontSize = Math.max(13, Math.min(25, Math.floor(width / 34)))
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs>
        <pattern id="ellaria-watermark" width="460" height="260" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
          <text x="12" y="70" fill="#ffffff" fill-opacity="0.23" font-family="Arial, sans-serif" font-size="${fontSize}" font-weight="700">${label}</text>
          <text x="180" y="205" fill="#ffffff" fill-opacity="0.19" font-family="Arial, sans-serif" font-size="${fontSize}" font-weight="700">${label}</text>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#ellaria-watermark)"/>
      <text x="3%" y="97%" fill="#ffffff" fill-opacity="0.55" font-family="Arial, sans-serif" font-size="${fontSize}" font-weight="700">${label}</text>
    </svg>`

    return image
      .composite([{ input: Buffer.from(svg), blend: 'over' }])
      .toBuffer()
  }
}
