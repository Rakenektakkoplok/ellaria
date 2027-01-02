
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Anda harus login' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat melakukan tindakan ini.' },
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
    const followerId = session.user.id
    const followingId =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>).followingId
        : undefined

    if (!followingId || typeof followingId !== 'string') {
      return NextResponse.json(
        { success: false, message: 'followingId diperlukan' },
        { status: 400 }
      )
    }

    if (followingId === followerId) {
      return NextResponse.json(
        { success: false, message: 'Tidak dapat mengikuti diri sendiri' },
        { status: 400 }
      )
    }

    const targetUser = await db.user.findUnique({
      where: { id: followingId },
      select: { id: true, username: true, isBanned: true },
    })

    if (!targetUser) {
      return NextResponse.json(
        { success: false, message: 'User tidak ditemukan' },
        { status: 404 }
      )
    }

    if (targetUser.isBanned) {
      return NextResponse.json(
        { success: false, message: 'User tidak dapat diikuti' },
        { status: 400 }
      )
    }

    const blocked = await db.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: followerId, blockedId: followingId },
          { blockerId: followingId, blockedId: followerId },
        ],
      },
      select: { id: true },
    })

    if (blocked) {
      return NextResponse.json(
        { success: false, message: 'Tidak dapat mengikuti user ini' },
        { status: 403 }
      )
    }

    const existingFollow = await db.follow.findUnique({
      where: {
        followerId_followingId: {
          followerId,
          followingId,
        },
      },
    })

    if (existingFollow) {
      return NextResponse.json({
        success: true,
        following: true,
        message: `Sudah mengikuti ${targetUser.username}`,
      })
    }

    const shouldNotify = await shouldSendNotification(followingId, 'FOLLOW', new Date(), db)

    const created = await db.$transaction(async (tx) => {
      const inserted = await tx.follow.createMany({
        data: [{ followerId, followingId }],
        skipDuplicates: true,
      })
      if (inserted.count === 0) return false

      await tx.user.update({
        where: { id: followerId },
        data: { followingCount: { increment: 1 } },
      })

      await tx.user.update({
        where: { id: followingId },
        data: { followersCount: { increment: 1 } },
      })

      if (shouldNotify) {
        await tx.notification.create({
          data: {
            userId: followingId,
            type: 'FOLLOW',
            title: 'Pengikut baru',
            message: `${session.user.username ?? 'Seseorang'} mulai mengikuti Anda`,
            data: {
              followerId,
              followerUsername: session.user.username ?? null,
            },
          },
        })
      }
      return true
    })

    return NextResponse.json({
      success: true,
      following: true,
      message: created
        ? `Sekarang mengikuti ${targetUser.username}`
        : `Sudah mengikuti ${targetUser.username}`,
    })
  } catch (error) {
    console.error('FOLLOW_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal mengikuti user' },
      { status: 500 }
    )
  }
  })
}

export async function DELETE(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Anda harus login' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat melakukan tindakan ini.' },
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
    const followerId = session.user.id
    const followingId =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>).followingId
        : undefined

    if (!followingId || typeof followingId !== 'string') {
      return NextResponse.json(
        { success: false, message: 'followingId diperlukan' },
        { status: 400 }
      )
    }

    const existingFollow = await db.follow.findUnique({
      where: {
        followerId_followingId: {
          followerId,
          followingId,
        },
      },
    })

    if (!existingFollow) {
      return NextResponse.json({
        success: true,
        following: false,
        message: 'Belum mengikuti user tersebut',
      })
    }

    await db.$transaction(async (tx) => {
      const deleted = await tx.follow.deleteMany({
        where: { followerId, followingId },
      })
      if (deleted.count === 0) return

      await tx.user.update({
        where: { id: followerId },
        data: { followingCount: { decrement: 1 } },
      })

      await tx.user.update({
        where: { id: followingId },
        data: { followersCount: { decrement: 1 } },
      })
    })

    return NextResponse.json({
      success: true,
      following: false,
      message: 'Berhenti mengikuti user',
    })
  } catch (error) {
    console.error('UNFOLLOW_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal berhenti mengikuti user' },
      { status: 500 }
    )
  }
  })
}

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const { searchParams } = new URL(req.url)
    const userId = searchParams.get('userId')
    const list = searchParams.get('list')
    const session = await getServerSession(createAuthOptions(db))
    const viewerId = session?.user?.id ?? null

    if (!userId) {
      return NextResponse.json(
        { success: false, message: 'userId diperlukan' },
        { status: 400 }
      )
    }

    // Public profile lists are readable without login. Block relationships are
    // still respected whenever a signed-in viewer is available.
    if (list === 'followers' || list === 'following') {
      const target = await db.user.findUnique({
        where: { id: userId },
        select: { id: true },
      })
      if (!target) {
        return NextResponse.json(
          { success: false, message: 'User tidak ditemukan' },
          { status: 404 }
        )
      }

      const relationWhere = list === 'followers'
        ? { followingId: userId }
        : { followerId: userId }
      const relations = await db.follow.findMany({
        where: relationWhere,
        select: {
          follower: {
            select: { id: true, username: true, displayName: true, avatar: true, isBanned: true },
          },
          following: {
            select: { id: true, username: true, displayName: true, avatar: true, isBanned: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      })
      const candidates = relations
        .map((relation) => list === 'followers' ? relation.follower : relation.following)
        .filter((item) => !item.isBanned && item.id !== viewerId)
      const blocked = viewerId && candidates.length
        ? await db.userBlock.findMany({
            where: {
              OR: [
                { blockerId: viewerId, blockedId: { in: candidates.map((item) => item.id) } },
                { blockerId: { in: candidates.map((item) => item.id) }, blockedId: viewerId },
              ],
            },
            select: { blockerId: true, blockedId: true },
          })
        : []
      const blockedIds = new Set(blocked.flatMap((item) => [item.blockerId, item.blockedId]))
      return NextResponse.json({
        success: true,
        users: candidates
          .filter((item) => !blockedIds.has(item.id))
          .map(({ id, username, displayName, avatar }) => ({ id, username, displayName, avatar })),
      }, { headers: { 'Cache-Control': 'private, no-store' } })
    }

    if (!viewerId) {
      return NextResponse.json(
        { success: false, message: 'Anda harus login' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(viewerId))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat melakukan tindakan ini.' },
        { status: 403 }
      )
    }

    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        followersCount: true,
        followingCount: true,
      },
    })

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'User tidak ditemukan' },
        { status: 404 }
      )
    }

    const [follow, blocked] = await Promise.all([
      db.follow.findUnique({
        where: {
          followerId_followingId: {
            followerId: viewerId,
            followingId: userId,
          },
        },
      }),
      db.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: viewerId, blockedId: userId },
            { blockerId: userId, blockedId: viewerId },
          ],
        },
        select: { id: true },
      }),
    ])

    return NextResponse.json({
      success: true,
      following: !!follow && !blocked,
      blocked: !!blocked,
      user,
    }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('FOLLOW_STATUS_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal mengambil status follow' },
      { status: 500 }
    )
  }
  })
}
