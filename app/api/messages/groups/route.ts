import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store, max-age=0' }

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers })
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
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

    const users = await prisma.user.findMany({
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
    if (missing.length) {
      return json({ success: false, message: `Username tidak ditemukan: ${missing.join(', ')}` }, 404)
    }

    if (users.some((user) => user.id === userId)) {
      return json({ success: false, message: 'Username sendiri tidak perlu dimasukkan.' }, 400)
    }

    const blockedMember = await prisma.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: { in: users.map((user) => user.id) } },
          { blockerId: { in: users.map((user) => user.id) }, blockedId: userId },
        ],
      },
      select: { id: true },
    })
    if (blockedMember) {
      return json({ success: false, message: 'Grup tidak dapat dibuat karena ada anggota dengan hubungan blokir.' }, 403)
    }

    const conversation = await prisma.conversation.create({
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
    console.error('CREATE_MESSAGE_GROUP_ERROR:', error)
    return json({ success: false, message: 'Grup gagal dibuat.' }, 500)
  }
}
