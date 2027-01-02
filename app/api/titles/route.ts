import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, message: 'Silakan login terlebih dahulu.' }, { status: 401 })
    }
    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengakses kosmetik.' }, { status: 403 })
    }

    const titles = await db.userTitle.findMany({
      where: { userId: session.user.id },
      include: { title: true },
      orderBy: { awardedAt: 'desc' },
    })

    return NextResponse.json(
      { success: true, data: titles },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  } catch (error) {
    console.error('GET TITLES ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memuat title.' }, { status: 500 })
  }
  })
}

export async function PUT(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, message: 'Silakan login terlebih dahulu.' }, { status: 401 })
    }
    const userId = session.user.id

    if (!(await isActiveUser(userId, db))) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengubah kosmetik.' }, { status: 403 })
    }

    let body: Record<string, unknown>
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }

    const titleId = body.titleId
    if (titleId !== null && (typeof titleId !== 'string' || !titleId.trim() || titleId.length > 191)) {
      return NextResponse.json({ success: false, message: 'Title tidak valid.' }, { status: 400 })
    }

    const result = await db.$transaction(async (tx) => {
      if (typeof titleId === 'string') {
        const owned = await tx.userTitle.findUnique({
          where: { userId_titleId: { userId, titleId } },
          select: { id: true },
        })
        if (!owned) throw new Error('TITLE_NOT_OWNED')
      }

      await tx.userTitle.updateMany({
        where: { userId },
        data: { isActive: false },
      })

      if (typeof titleId === 'string') {
        return tx.userTitle.updateMany({
          where: { userId, titleId },
          data: { isActive: true },
        })
      }
      return { count: 1 }
    })

    if (result.count !== 1) {
      return NextResponse.json({ success: false, message: 'Title tidak ditemukan di inventory.' }, { status: 404 })
    }

    return NextResponse.json({
      success: true,
      message: titleId === null ? 'Title dilepas.' : 'Title berhasil dipakai.',
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'TITLE_NOT_OWNED') {
      return NextResponse.json({ success: false, message: 'Kamu belum memiliki title ini.' }, { status: 404 })
    }
    console.error('PUT TITLE ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal mengubah title.' }, { status: 500 })
  }
  })
}
