import { NextResponse } from 'next/server'
import { getStorageProvider } from '@/lib/storage/provider'

type RouteContext = {
  params: { key: string[] } | Promise<{ key: string[] }>
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const params = await context.params
    const key = params.key.join('/')

    if (!key || key.startsWith('/') || key.split('/').some(part => part === '..')) {
      return NextResponse.json(
        { success: false, message: 'Invalid storage key' },
        { status: 400 },
      )
    }

    const signedUrl = await getStorageProvider().getSignedUrl(key, 300)

    return NextResponse.redirect(signedUrl, {
      status: 302,
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (error) {
    console.error('Storage image access error:', error)
    return NextResponse.json(
      { success: false, message: 'Gambar tidak dapat diakses' },
      { status: 404 },
    )
  }
}
