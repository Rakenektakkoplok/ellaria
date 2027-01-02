import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    if (!(await isActiveUser(session.user.id, db))) return NextResponse.json({ success: false, message: 'Akun tidak tersedia atau dibatasi.' }, { status: 403 })

    const notifications = await db.notification.findMany({
      where: { userId: session.user.id, type: 'COMMUNITY_INVITE' },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
    const invitations = []
    for (const notification of notifications) {
      const data = notification.data && typeof notification.data === 'object' && !Array.isArray(notification.data)
        ? notification.data as Record<string, unknown>
        : {}
      const communityId = typeof data.communityId === 'string' ? data.communityId : ''
      if (!communityId) {
        await db.notification.delete({ where: { id: notification.id } }).catch(() => null)
        continue
      }
      const community = await db.community.findFirst({
        where: { id: communityId, isActive: true },
        select: { id: true, name: true, description: true, type: true },
      })
      if (!community) {
        await db.notification.delete({ where: { id: notification.id } }).catch(() => null)
        continue
      }
      const inviterId = typeof data.inviterId === 'string' ? data.inviterId : ''
      const inviter = inviterId ? await db.user.findUnique({
        where: { id: inviterId },
        select: { username: true, displayName: true },
      }) : null
      invitations.push({
        id: notification.id,
        community,
        inviterName: inviter?.displayName?.trim() || inviter?.username || 'Pengguna Ellaria',
        createdAt: notification.createdAt,
      })
    }
    return NextResponse.json({ success: true, invitations })
  } catch (error) {
    console.error('GET COMMUNITY INVITATIONS ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memuat undangan komunitas.' }, { status: 500 })
  }
  })
}
