import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'

type Context = { params: Promise<{ username: string }> }
const noStore = { 'Cache-Control': 'private, no-store, max-age=0' }

export async function POST(_req: Request, { params }: Context) {
  try {
    const session = await getServerSession(authOptions)
    const viewerId = session?.user?.id
    if (!viewerId) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401, headers: noStore })
    if (!(await isActiveUser(viewerId))) return NextResponse.json({ success: false, message: 'Akun tidak aktif.' }, { status: 403, headers: noStore })

    const { username } = await params
    const profile = await prisma.user.findUnique({ where: { username }, select: { id: true, isBanned: true, profileViewHistoryEnabled: true } })
    if (!profile || profile.isBanned) return NextResponse.json({ success: false }, { status: 404, headers: noStore })
    const viewer = await prisma.user.findUnique({ where: { id: viewerId }, select: { profileViewHistoryEnabled: true } })
    if (!viewer?.profileViewHistoryEnabled || !profile.profileViewHistoryEnabled) return NextResponse.json({ success: true, recorded: false }, { headers: noStore })
    if (profile.id === viewerId) return NextResponse.json({ success: true, recorded: false }, { headers: noStore })

    const blocked = await prisma.userBlock.findFirst({
      where: { OR: [{ blockerId: viewerId, blockedId: profile.id }, { blockerId: profile.id, blockedId: viewerId }] },
      select: { id: true },
    })
    if (blocked) return NextResponse.json({ success: true, recorded: false }, { headers: noStore })

    await prisma.profileView.upsert({
      where: { profileId_viewerId: { profileId: profile.id, viewerId } },
      create: { profileId: profile.id, viewerId },
      update: { lastVisitedAt: new Date() },
    })
    return NextResponse.json({ success: true, recorded: true }, { headers: noStore })
  } catch (error) {
    console.error('PROFILE VIEW TRACKING ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal mencatat kunjungan.' }, { status: 500, headers: noStore })
  }
}

export async function GET(_req: Request, { params }: Context) {
  try {
    const session = await getServerSession(authOptions)
    const ownerId = session?.user?.id
    if (!ownerId) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401, headers: noStore })
    const { username } = await params
    const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { username: true } })
    if (!owner || owner.username !== username) return NextResponse.json({ success: false, message: 'Tidak diizinkan.' }, { status: 403, headers: noStore })

    const settings = await prisma.user.findUnique({ where: { id: ownerId }, select: { profileViewHistoryEnabled: true } })
    const enabled = settings?.profileViewHistoryEnabled ?? true
    const visits = enabled ? await prisma.profileView.findMany({
      where: { profileId: ownerId, viewer: { isBanned: false, profileViewHistoryEnabled: true } },
      orderBy: { lastVisitedAt: 'desc' },
      take: 100,
      select: {
        lastVisitedAt: true,
        viewer: { select: { id: true, username: true, displayName: true, avatar: true, role: true, level: true } },
      },
    }) : []
    return NextResponse.json({ success: true, visitors: visits, enabled }, { headers: noStore })
  } catch (error) {
    console.error('PROFILE VISITORS ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memuat pengunjung.' }, { status: 500, headers: noStore })
  }
}


export async function PATCH(req: Request, { params }: Context) {
  try {
    const session = await getServerSession(authOptions)
    const ownerId = session?.user?.id
    if (!ownerId) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401, headers: noStore })
    const { username } = await params
    const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { username: true } })
    if (!owner || owner.username !== username) return NextResponse.json({ success: false, message: 'Tidak diizinkan.' }, { status: 403, headers: noStore })
    const body = await req.json().catch(() => null)
    if (typeof body?.enabled !== 'boolean') return NextResponse.json({ success: false, message: 'Pengaturan tidak valid.' }, { status: 400, headers: noStore })
    if (!body.enabled) {
      await prisma.$transaction([
        prisma.profileView.deleteMany({ where: { OR: [{ viewerId: ownerId }, { profileId: ownerId }] } }),
        prisma.user.update({ where: { id: ownerId }, data: { profileViewHistoryEnabled: false } }),
      ])
    } else {
      await prisma.user.update({ where: { id: ownerId }, data: { profileViewHistoryEnabled: true } })
    }
    return NextResponse.json({ success: true, enabled: body.enabled }, { headers: noStore })
  } catch (error) {
    console.error('PROFILE VIEW PRIVACY UPDATE ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal menyimpan pengaturan.' }, { status: 500, headers: noStore })
  }
}
