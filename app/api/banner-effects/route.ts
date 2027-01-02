import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

export async function PUT(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    const userId = session.user.id
    if (!(await isActiveUser(userId, db))) return NextResponse.json({ success: false, message: 'Akun tidak dapat mengubah efek banner.' }, { status: 403 })
    let body: Record<string, unknown>
    try { body = await req.json() } catch { return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 }) }
    const effectId = body?.effectId
    if (effectId !== null && (typeof effectId !== 'string' || !effectId.trim() || effectId.length > 191)) {
      return NextResponse.json({ success: false, message: 'Efek banner tidak valid.' }, { status: 400 })
    }
    await db.$transaction(async (tx) => {
      if (typeof effectId === 'string') {
        const owned = await tx.userBannerEffect.findUnique({ where: { userId_effectId: { userId, effectId } }, select: { id: true } })
        if (!owned) throw new Error('BANNER_EFFECT_NOT_OWNED')
      }
      await tx.userBannerEffect.updateMany({ where: { userId }, data: { isActive: false } })
      if (typeof effectId === 'string') {
        await tx.userBannerEffect.update({ where: { userId_effectId: { userId, effectId } }, data: { isActive: true } })
      }
    })
    return NextResponse.json({ success: true, message: effectId === null ? 'Efek banner dilepas.' : 'Efek banner berhasil dipakai.' })
  } catch (error) {
    if (error instanceof Error && error.message === 'BANNER_EFFECT_NOT_OWNED') return NextResponse.json({ success: false, message: 'Kamu belum memiliki efek ini.' }, { status: 404 })
    console.error('BANNER_EFFECT_EQUIP:', error)
    return NextResponse.json({ success: false, message: 'Gagal mengubah efek banner.' }, { status: 500 })
  }
  })
}
