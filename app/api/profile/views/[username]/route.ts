import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

type Context = { params: Promise<{ username: string }> }
const noStore = { 'Cache-Control': 'private, no-store, max-age=0' }

export async function POST(_req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    const viewerId = session?.user?.id
    if (!viewerId) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401, headers: noStore })
    if (!(await isActiveUser(viewerId, db))) return NextResponse.json({ success: false, message: 'Akun tidak aktif.' }, { status: 403, headers: noStore })

    const { username } = await params
    const profile = await db.user.findUnique({ where: { username }, select: { id: true, isBanned: true } })
    if (!profile || profile.isBanned) return NextResponse.json({ success: false }, { status: 404, headers: noStore })
    if (profile.id === viewerId) return NextResponse.json({ success: true, recorded: false }, { headers: noStore })

    const blocked = await db.userBlock.findFirst({
      where: { OR: [{ blockerId: viewerId, blockedId: profile.id }, { blockerId: profile.id, blockedId: viewerId }] },
      select: { id: true },
    })
    if (blocked) return NextResponse.json({ success: true, recorded: false }, { headers: noStore })

    await db.profileView.upsert({
      where: { profileId_viewerId: { profileId: profile.id, viewerId } },
      create: { profileId: profile.id, viewerId },
      update: { lastVisitedAt: new Date() },
    })
    return NextResponse.json({ success: true, recorded: true }, { headers: noStore })
  } catch (error) {
    console.error('PROFILE VIEW TRACKING ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal mencatat kunjungan.' }, { status: 500, headers: noStore })
  }
  })
}

export async function GET(_req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    const ownerId = session?.user?.id
    if (!ownerId) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401, headers: noStore })
    const { username } = await params
    const owner = await db.user.findUnique({ where: { id: ownerId }, select: { username: true } })
    if (!owner || owner.username !== username) return NextResponse.json({ success: false, message: 'Tidak diizinkan.' }, { status: 403, headers: noStore })

    const visits = await db.profileView.findMany({
      where: { profileId: ownerId, viewer: { isBanned: false } },
      orderBy: { lastVisitedAt: 'desc' },
      take: 100,
      select: {
        lastVisitedAt: true,
        viewer: { select: { id: true, username: true, displayName: true, avatar: true, role: true, level: true } },
      },
    })
    return NextResponse.json({ success: true, visitors: visits }, { headers: noStore })
  } catch (error) {
    console.error('PROFILE VISITORS ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memuat pengunjung.' }, { status: 500, headers: noStore })
  }
  })
}
