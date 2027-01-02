function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} belum diatur di environment variables`)
  return value
}

async function createSignature(params: Record<string, string>, secret: string) {
  const content = Object.keys(params).sort().map(key => `${key}=${params[key]}`).join('&')
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(content + secret))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function uploadToCloudinary(
  buffer: Buffer,
  mimeType: string,
  category: string,
  resourceType: 'image' | 'video' = 'image'
) {
  const cloudName = required('CLOUDINARY_CLOUD_NAME')
  const apiKey = required('CLOUDINARY_API_KEY')
  const apiSecret = required('CLOUDINARY_API_SECRET')
  const allowedFolders = ['avatars', 'covers', 'posts', 'comments', 'cosmetics', 'banners']

  if (!allowedFolders.includes(category)) throw new Error('Kategori Cloudinary tidak diizinkan')
  if (resourceType === 'video' && category !== 'posts') throw new Error('Video hanya diizinkan untuk Story dan postingan.')

  const timestamp = Math.floor(Date.now() / 1000).toString()
  const folder = `ellaria/${category}`
  const publicId = crypto.randomUUID()
  const params = { folder, public_id: publicId, timestamp }
  const signature = await createSignature(params, apiSecret)

  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(buffer)], { type: mimeType }))
  form.append('api_key', apiKey)
  form.append('timestamp', timestamp)
  form.append('folder', folder)
  form.append('public_id', publicId)
  form.append('signature', signature)

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`,
    { method: 'POST', body: form, cache: 'no-store' }
  )
  const result = await response.json()

  if (!response.ok || !result.secure_url) throw new Error('Upload Cloudinary gagal')

  return {
    url: result.secure_url as string,
    publicId: result.public_id as string,
  }
}
