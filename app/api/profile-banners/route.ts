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
    if (!(await isActiveUser(userId, db))) return NextResponse.json({ success: false, message: 'Akun tidak dapat mengubah banner.' }, { status: 403 })
    let body: Record<string, unknown>
    try { body = await req.json() } catch { return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 }) }
    const bannerId = body?.bannerId
    if (bannerId !== null && (typeof bannerId !== 'string' || !bannerId.trim() || bannerId.length > 191)) {
      return NextResponse.json({ success: false, message: 'Banner tidak valid.' }, { status: 400 })
    }
    await db.$transaction(async (tx) => {
      if (typeof bannerId === 'string') {
        const owned = await tx.userProfileBanner.findUnique({ where: { userId_bannerId: { userId, bannerId } }, select: { id: true } })
        if (!owned) throw new Error('BANNER_NOT_OWNED')
      }
      await tx.userProfileBanner.updateMany({ where: { userId }, data: { isActive: false } })
      if (typeof bannerId === 'string') {
        await tx.userProfileBanner.update({ where: { userId_bannerId: { userId, bannerId } }, data: { isActive: true } })
      }
      // Keep the user's uploaded coverImage separate from the equipped Shop banner.
      // Profile pages render the active cosmetic banner first and fall back to coverImage.
    })
    return NextResponse.json({ success: true, message: bannerId === null ? 'Banner profil dilepas.' : 'Banner profil berhasil dipakai.' })
  } catch (error) {
    if (error instanceof Error && error.message === 'BANNER_NOT_OWNED') return NextResponse.json({ success: false, message: 'Kamu belum memiliki banner ini.' }, { status: 404 })
    console.error('PROFILE_BANNER_EQUIP:', error)
    return NextResponse.json({ success: false, message: 'Gagal mengubah banner profil.' }, { status: 500 })
  }
  })
}
