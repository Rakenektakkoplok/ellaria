import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

type Params = { params: Promise<{ id: string }> }

export async function POST(_req: Request, { params }: Params) {
  return withRuntimePrisma(async (db) => {
  const { id } = await params
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    if (!(await isActiveUser(session.user.id, db))) return NextResponse.json({ success: false, message: 'Akun tidak tersedia atau dibatasi.' }, { status: 403 })

    const invitation = await db.notification.findFirst({
      where: { id, userId: session.user.id, type: 'COMMUNITY_INVITE' },
    })
    if (!invitation) return NextResponse.json({ success: false, message: 'Undangan tidak ditemukan atau sudah diproses.' }, { status: 404 })
    const data = invitation.data && typeof invitation.data === 'object' && !Array.isArray(invitation.data)
      ? invitation.data as Record<string, unknown>
      : {}
    const communityId = typeof data.communityId === 'string' ? data.communityId : ''
    if (!communityId) {
      await db.notification.delete({ where: { id } })
      return NextResponse.json({ success: false, message: 'Undangan tidak valid.' }, { status: 400 })
    }
    const community = await db.community.findFirst({ where: { id: communityId, isActive: true } })
    if (!community) {
      await db.notification.delete({ where: { id } })
      return NextResponse.json({ success: false, message: 'Komunitas sudah tidak tersedia.' }, { status: 404 })
    }

    await db.$transaction(async tx => {
      await tx.communityMember.upsert({
        where: { communityId_userId: { communityId, userId: session.user.id } },
        update: {},
        create: { communityId, userId: session.user.id, role: 'MEMBER' },
      })
      await tx.notification.delete({ where: { id } })
    })
    return NextResponse.json({ success: true, message: 'Undangan diterima. Kamu sekarang menjadi anggota komunitas.' })
  } catch (error) {
    console.error('ACCEPT COMMUNITY INVITATION ERROR:', error)
    return NextResponse.json({ success: false, message: 'Undangan gagal diterima.' }, { status: 500 })
  }
  })
}

export async function DELETE(_req: Request, { params }: Params) {
  return withRuntimePrisma(async (db) => {
  const { id } = await params
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    if (!(await isActiveUser(session.user.id, db))) return NextResponse.json({ success: false, message: 'Akun tidak tersedia atau dibatasi.' }, { status: 403 })
    const result = await db.notification.deleteMany({
      where: { id, userId: session.user.id, type: 'COMMUNITY_INVITE' },
    })
    if (!result.count) return NextResponse.json({ success: false, message: 'Undangan tidak ditemukan atau sudah diproses.' }, { status: 404 })
    return NextResponse.json({ success: true, message: 'Undangan ditolak.' })
  } catch (error) {
    console.error('DECLINE COMMUNITY INVITATION ERROR:', error)
    return NextResponse.json({ success: false, message: 'Undangan gagal ditolak.' }, { status: 500 })
  }
  })
}
