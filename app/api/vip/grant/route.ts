import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Role } from '@prisma/client'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { VIPService } from '@/lib/vip/vip.service'

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const actor = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        role: true,
        isBanned: true,
        userRoles: { select: { role: true } },
      },
    })
    const actorRoles = new Set<Role>([
      ...(actor ? [actor.role] : []),
      ...(actor?.userRoles.map((item) => item.role) ?? []),
    ])

    const actorActive = await isActiveUser(session.user.id, db)
    if (
      !actor ||
      actor.isBanned ||
      !actorActive ||
      (!actorRoles.has(Role.FOUNDER) && !actorRoles.has(Role.ADMIN))
    ) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki izin' },
        { status: 403 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format permintaan tidak valid.' },
        { status: 400 }
      )
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, message: 'Data VIP tidak valid.' },
        { status: 400 }
      )
    }

    const input = body as Record<string, unknown>
    const userId = typeof input.userId === 'string' ? input.userId.trim() : ''
    const planId = typeof input.planId === 'string' ? input.planId.trim() : ''

    if (!userId || !planId || userId.length > 191 || planId.length > 191) {
      return NextResponse.json(
        { success: false, message: 'userId dan planId wajib diisi dengan benar.' },
        { status: 400 }
      )
    }

    const [user, plan] = await Promise.all([
      db.user.findUnique({
        where: { id: userId },
        select: { id: true },
      }),
      db.vIPPlan.findUnique({
        where: { id: planId },
        select: { id: true, isActive: true },
      }),
    ])

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'User tidak ditemukan' },
        { status: 404 }
      )
    }

    if (!plan || !plan.isActive) {
      return NextResponse.json(
        { success: false, message: 'Paket VIP tidak ditemukan' },
        { status: 404 }
      )
    }

    const vip = await VIPService.grantVIP(userId, planId, session.user.id, db)

    return NextResponse.json({
      success: true,
      message: 'VIP berhasil diberikan. Masa aktif ditambahkan jika VIP sebelumnya masih aktif.',
      data: vip,
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'VIP_GRANT_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Izin memberikan VIP sudah tidak tersedia.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'VIP_TARGET_UNAVAILABLE') {
      return NextResponse.json({ success: false, message: 'Akun penerima VIP tidak tersedia.' }, { status: 404 })
    }
    if (error instanceof Error && error.message === 'VIP_PLAN_UNAVAILABLE') {
      return NextResponse.json({ success: false, message: 'Paket VIP tidak tersedia atau durasinya tidak valid.' }, { status: 404 })
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return NextResponse.json({ success: false, message: 'Data VIP berubah. Muat ulang lalu coba lagi.' }, { status: 409 })
    }
    console.error('POST /api/vip/grant:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal memberikan VIP' },
      { status: 500 }
    )
  }
  })
}
