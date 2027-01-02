import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { z } from 'zod'

type Params = { params: Promise<{ id: string }> }
const inviteSchema = z.object({ username: z.string().trim().min(1).max(30) })
const transferSchema = z.object({ userId: z.string().min(1) })

async function ownerContext(communityId: string, userId: string, db: import('@prisma/client').PrismaClient) {
  const [community, membership] = await Promise.all([
    db.community.findFirst({ where: { id: communityId, isActive: true } }),
    db.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId } },
    }),
  ])
  return { community, membership }
}

export async function GET(_req: Request, { params }: Params) {
  return withRuntimePrisma(async (db) => {
  const { id } = await params
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    if (!(await isActiveUser(session.user.id, db))) return NextResponse.json({ success: false, message: 'Akun tidak tersedia atau dibatasi.' }, { status: 403 })
    const { community, membership } = await ownerContext(id, session.user.id, db)
    if (!community) return NextResponse.json({ success: false, message: 'Komunitas tidak ditemukan.' }, { status: 404 })
    if (membership?.role !== 'OWNER') return NextResponse.json({ success: false, message: 'Hanya pemilik komunitas yang dapat mengelola anggota.' }, { status: 403 })

    const members = await db.communityMember.findMany({
      where: { communityId: id },
      select: {
        id: true,
        userId: true,
        role: true,
        joinedAt: true,
        user: { select: { id: true, username: true, displayName: true, avatar: true } },
      },
      orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
    })
    return NextResponse.json({ success: true, members })
  } catch (error) {
    console.error('GET COMMUNITY MEMBERS ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memuat anggota komunitas.' }, { status: 500 })
  }
  })
}

export async function POST(req: Request, { params }: Params) {
  return withRuntimePrisma(async (db) => {
  const { id } = await params
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    if (!(await isActiveUser(session.user.id, db))) return NextResponse.json({ success: false, message: 'Akun tidak tersedia atau dibatasi.' }, { status: 403 })
    const { community, membership } = await ownerContext(id, session.user.id, db)
    if (!community) return NextResponse.json({ success: false, message: 'Komunitas tidak ditemukan.' }, { status: 404 })
    if (membership?.role !== 'OWNER') return NextResponse.json({ success: false, message: 'Hanya pemilik komunitas yang dapat mengundang anggota.' }, { status: 403 })

    let body: unknown
    try { body = await req.json() } catch { return NextResponse.json({ success: false, message: 'Format undangan tidak valid.' }, { status: 400 }) }
    const { username } = inviteSchema.parse(body)
    const target = await db.user.findFirst({
      where: { username: { equals: username, mode: 'insensitive' }, isBanned: false },
      select: { id: true, username: true },
    })
    if (!target) return NextResponse.json({ success: false, message: 'Pengguna aktif tidak ditemukan.' }, { status: 404 })
    if (target.id === session.user.id) return NextResponse.json({ success: false, message: 'Kamu sudah menjadi pemilik komunitas.' }, { status: 400 })

    const existingMember = await db.communityMember.findUnique({
      where: { communityId_userId: { communityId: id, userId: target.id } },
    })
    if (existingMember) return NextResponse.json({ success: false, message: 'Pengguna tersebut sudah menjadi anggota.' }, { status: 409 })

    const pending = await db.notification.findMany({
      where: { userId: target.id, type: 'COMMUNITY_INVITE' },
      select: { data: true },
      take: 100,
      orderBy: { createdAt: 'desc' },
    })
    if (pending.some(item => item.data && typeof item.data === 'object' && !Array.isArray(item.data) && (item.data as Record<string, unknown>).communityId === id)) {
      return NextResponse.json({ success: false, message: 'Undangan untuk pengguna ini masih menunggu jawaban.' }, { status: 409 })
    }

    await db.notification.create({
      data: {
        userId: target.id,
        type: 'COMMUNITY_INVITE',
        title: 'Undangan komunitas',
        message: `Kamu diundang bergabung ke komunitas ${community.name}.`,
        data: { communityId: id, communityName: community.name, inviterId: session.user.id },
      },
    })
    await db.auditLog.create({
      data: { userId: session.user.id, action: 'COMMUNITY_INVITE_SENT', targetId: id, targetType: 'Community', details: { invitedUserId: target.id, username: target.username } },
    }).catch(error => console.error('COMMUNITY INVITE AUDIT ERROR:', error))

    return NextResponse.json({ success: true, message: `Undangan dikirim ke @${target.username}.` }, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ success: false, message: 'Username tidak valid.' }, { status: 400 })
    console.error('INVITE COMMUNITY MEMBER ERROR:', error)
    return NextResponse.json({ success: false, message: 'Undangan gagal dikirim.' }, { status: 500 })
  }
  })
}

export async function PATCH(req: Request, { params }: Params) {
  return withRuntimePrisma(async (db) => {
  const { id } = await params
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    if (!(await isActiveUser(session.user.id, db))) return NextResponse.json({ success: false, message: 'Akun tidak tersedia atau dibatasi.' }, { status: 403 })
    const { community, membership } = await ownerContext(id, session.user.id, db)
    if (!community || membership?.role !== 'OWNER') return NextResponse.json({ success: false, message: 'Hanya pemilik komunitas yang dapat memindahkan kepemilikan.' }, { status: 403 })

    let body: unknown
    try { body = await req.json() } catch { return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 }) }
    const { userId } = transferSchema.parse(body)
    if (userId === session.user.id) return NextResponse.json({ success: false, message: 'Kamu sudah menjadi pemilik.' }, { status: 400 })

    const target = await db.communityMember.findUnique({
      where: { communityId_userId: { communityId: id, userId } },
    })
    if (!target || target.role === 'OWNER') return NextResponse.json({ success: false, message: 'Pilih anggota komunitas yang valid.' }, { status: 404 })

    await db.$transaction(async tx => {
      const currentOwner = await tx.communityMember.updateMany({
        where: { communityId: id, userId: session.user.id, role: 'OWNER' },
        data: { role: 'MEMBER' },
      })
      if (currentOwner.count !== 1) throw new Error('OWNER_CHANGED')
      const nextOwner = await tx.communityMember.updateMany({
        where: { communityId: id, userId, role: 'MEMBER' },
        data: { role: 'OWNER' },
      })
      if (nextOwner.count !== 1) throw new Error('TARGET_CHANGED')
      await tx.auditLog.create({
        data: { userId: session.user.id, action: 'COMMUNITY_OWNERSHIP_TRANSFERRED', targetId: id, targetType: 'Community', details: { previousOwnerId: session.user.id, newOwnerId: userId } },
      })
    })

    return NextResponse.json({ success: true, message: 'Kepemilikan komunitas berhasil dipindahkan.' })
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ success: false, message: 'Anggota tujuan tidak valid.' }, { status: 400 })
    if (error instanceof Error && ['OWNER_CHANGED', 'TARGET_CHANGED'].includes(error.message)) return NextResponse.json({ success: false, message: 'Keanggotaan berubah. Muat ulang daftar anggota.' }, { status: 409 })
    console.error('TRANSFER COMMUNITY OWNERSHIP ERROR:', error)
    return NextResponse.json({ success: false, message: 'Kepemilikan komunitas gagal dipindahkan.' }, { status: 500 })
  }
  })
}

export async function DELETE(req: Request, { params }: Params) {
  return withRuntimePrisma(async (db) => {
  const { id } = await params
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    if (!(await isActiveUser(session.user.id, db))) return NextResponse.json({ success: false, message: 'Akun tidak tersedia atau dibatasi.' }, { status: 403 })
    const { community, membership } = await ownerContext(id, session.user.id, db)
    if (!community || membership?.role !== 'OWNER') return NextResponse.json({ success: false, message: 'Hanya pemilik komunitas yang dapat mengeluarkan anggota.' }, { status: 403 })
    const userId = new URL(req.url).searchParams.get('userId')
    if (!userId || userId === session.user.id) return NextResponse.json({ success: false, message: 'Anggota tujuan tidak valid.' }, { status: 400 })
    const removed = await db.communityMember.deleteMany({
      where: { communityId: id, userId, role: { not: 'OWNER' } },
    })
    if (removed.count !== 1) return NextResponse.json({ success: false, message: 'Anggota tidak ditemukan atau kepemilikannya baru saja berubah.' }, { status: 409 })
    await db.auditLog.create({
      data: { userId: session.user.id, action: 'COMMUNITY_MEMBER_REMOVED', targetId: id, targetType: 'Community', details: { removedUserId: userId } },
    }).catch(error => console.error('COMMUNITY MEMBER AUDIT ERROR:', error))
    return NextResponse.json({ success: true, message: 'Anggota berhasil dikeluarkan.' })
  } catch (error) {
    console.error('REMOVE COMMUNITY MEMBER ERROR:', error)
    return NextResponse.json({ success: false, message: 'Anggota gagal dikeluarkan.' }, { status: 500 })
  }
  })
}
