import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store, max-age=0' }

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    const userId = session?.user?.id

    if (!userId) return json({ success: false, message: 'Silakan login terlebih dahulu.' }, 401)
    if (!(await isActiveUser(userId))) return json({ success: false, message: 'Akun Anda dibatasi atau tidak tersedia.' }, 403)

    const body: unknown = await req.json().catch(() => null)
    const payload = body && typeof body === 'object' && !Array.isArray(body)
      ? body as Record<string, unknown>
      : {}
    const name = typeof payload.name === 'string' ? payload.name.trim() : ''
    const rawUsernames: unknown[] = Array.isArray(payload.usernames) ? payload.usernames : []

    if (!name || name.length > 60) {
      return json({ success: false, message: 'Nama grup wajib diisi (maksimal 60 karakter).' }, 400)
    }

    const usernames: string[] = Array.from(new Set(
      rawUsernames
        .filter((value): value is string => typeof value === 'string')
        .map((value) => value.trim().replace(/^@/, '').toLowerCase())
        .filter((value) => value.length > 0)
    ))

    if (usernames.length < 2 || usernames.length > 19) {
      return json({ success: false, message: 'Masukkan 2 sampai 19 username anggota.' }, 400)
    }

    const conversation = await db.$transaction(async (tx) => {
      const creator = await tx.user.findUnique({
        where: { id: userId },
        select: { isBanned: true },
      })
      if (!creator || creator.isBanned) throw new Error('GROUP_CREATOR_UNAVAILABLE')

      const users = await tx.user.findMany({
        where: {
          OR: usernames.map((username: string) => ({
            username: { equals: username, mode: 'insensitive' as const },
          })),
          isBanned: false,
        },
        select: { id: true, username: true, displayName: true, avatar: true },
      })

      const found = new Set(users.map((user) => user.username.toLowerCase()))
      const missing = usernames.filter((username) => !found.has(username))
      if (missing.length) throw new Error('GROUP_MEMBERS_NOT_FOUND')
      if (users.some((user) => user.id === userId)) {
        throw new Error('GROUP_CONTAINS_CREATOR')
      }

      const groupMemberIds = [userId, ...users.map((user) => user.id)]
      const blockedMember = await tx.userBlock.findFirst({
        where: {
          blockerId: { in: groupMemberIds },
          blockedId: { in: groupMemberIds },
        },
        select: { id: true },
      })
      if (blockedMember) throw new Error('GROUP_MEMBER_BLOCKED')

      return tx.conversation.create({
        data: {
          isGroup: true,
          groupName: name,
          createdById: userId,
          requestStatus: 'ACCEPTED',
          participants: {
            create: [
              { userId },
              ...users.map((user) => ({ userId: user.id })),
            ],
          },
        },
        include: {
          participants: {
            include: {
              user: {
                select: { id: true, username: true, displayName: true, avatar: true },
              },
            },
          },
        },
      })
    }, { isolationLevel: 'Serializable' })

    return json({
      success: true,
      data: {
        id: conversation.id,
        groupName: conversation.groupName,
        isGroup: true,
        members: conversation.participants.map((participant) => ({
          ...participant.user,
          role: participant.role,
          isOwner: participant.userId === userId,
        })),
        memberCount: conversation.participants.length,
      },
    }, 201)
  } catch (error) {
    const code = error instanceof Error ? error.message : ''
    if (code === 'GROUP_CREATOR_UNAVAILABLE') {
      return json({ success: false, message: 'Akun Anda dibatasi atau tidak tersedia.' }, 403)
    }
    if (code === 'GROUP_MEMBERS_NOT_FOUND') {
      return json({ success: false, message: 'Salah satu username tidak ditemukan atau akunnya tidak aktif.' }, 404)
    }
    if (code === 'GROUP_CONTAINS_CREATOR') {
      return json({ success: false, message: 'Username sendiri tidak perlu dimasukkan.' }, 400)
    }
    if (code === 'GROUP_MEMBER_BLOCKED') {
      return json({ success: false, message: 'Grup tidak dapat dibuat karena ada anggota dengan hubungan blokir.' }, 403)
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return json({ success: false, message: 'Keanggotaan atau hubungan blokir berubah bersamaan. Muat ulang lalu coba lagi.' }, 409)
    }
    console.error('CREATE_MESSAGE_GROUP_ERROR:', error)
    return json({ success: false, message: 'Grup gagal dibuat.' }, 500)
  }
  })
}
