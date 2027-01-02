
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}

const noStore = { 'Cache-Control': 'private, no-store, max-age=0' }

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        {
          success: false,
          message: 'Silakan login terlebih dahulu.',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat mengakses pengaturan arsip Story.' },
        { status: 403, headers: noStore }
      )
    }

    const user = await db.user.findUnique({
      where: {
        id: session.user.id,
      },
      select: {
        storyArchiveEnabled: true,
      },
    })

    if (!user) {
      return privateJson(
        {
          success: false,
          message: 'Akun tidak ditemukan.',
        },
        { status: 404 }
      )
    }

    return privateJson({
      success: true,
      enabled: user.storyArchiveEnabled,
    }, { headers: noStore })
  } catch (error) {
    console.error('GET STORY ARCHIVE SETTINGS ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal mengambil pengaturan arsip Story.',
      },
      { status: 500 }
    )
  }
  })
}
    


export async function PATCH(req: Request) {
  return withRuntimePrisma(async (db) => {
  const headers = { 'Cache-Control': 'private, no-store, max-age=0' }
  try {
    const session = await getServerSession(createAuthOptions(db))
    const userId = session?.user?.id
    if (!userId) {
      return privateJson({ success: false, message: 'Silakan login terlebih dahulu.' }, { status: 401, headers })
    }
    if (!(await isActiveUser(userId))) {
      return privateJson({ success: false, message: 'Akun tidak dapat mengubah pengaturan arsip Story.' }, { status: 403, headers })
    }
    let body: unknown
    try { body = await req.json() } catch {
      return privateJson({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400, headers })
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof (body as Record<string, unknown>).enabled !== 'boolean') {
      return privateJson({ success: false, message: 'Status arsip harus berupa boolean.' }, { status: 400, headers })
    }
    const enabled = (body as { enabled: boolean }).enabled
    const result = await db.user.updateMany({
      where: { id: userId, isBanned: false },
      data: { storyArchiveEnabled: enabled },
    })
    if (result.count === 0) {
      return privateJson({ success: false, message: 'Akun tidak ditemukan atau tidak aktif.' }, { status: 403, headers })
    }
    return privateJson({ success: true, enabled, message: enabled ? 'Arsip Story diaktifkan.' : 'Arsip Story dinonaktifkan. Story yang sudah tersimpan tidak dihapus.' }, { headers })
  } catch (error) {
    console.error('UPDATE STORY ARCHIVE SETTINGS ERROR:', error)
    return privateJson({ success: false, message: 'Gagal memperbarui pengaturan arsip Story.' }, { status: 500, headers })
  }
  })
}
