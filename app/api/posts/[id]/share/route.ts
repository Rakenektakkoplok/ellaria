
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActivePostUser } from '@/lib/posts/ensure-active-user'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'

type Context = {
  params: Promise<{
    id: string
  }>
}

const shareSchema = z.object({
  recipientIds: z
    .array(z.string().min(1))
    .min(1)
    .max(20),
})

export async function POST(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Silakan login terlebih dahulu.',
        },
        { status: 401 }
      )
    }

    if (!(await isActivePostUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat membagikan postingan.' },
        { status: 403 }
      )
    }

    let body: unknown

    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: 'Format permintaan tidak valid.',
        },
        { status: 400 }
      )
    }

    const parsed = shareSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: 'Pilih 1 sampai 20 penerima.',
        },
        { status: 400 }
      )
    }

    const senderId = session.user.id
    const recipientIds = Array.from(
      new Set(parsed.data.recipientIds)
    ).filter((id) => id !== senderId)

    if (recipientIds.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Pilih pengguna lain sebagai penerima.',
        },
        { status: 400 }
      )
    }

    const post = await db.post.findUnique({
      where: { id: routeParams.id },
      select: {
        id: true,
        userId: true,
        content: true,
        visibility: true,
      },
    })

    if (!post) {
      return NextResponse.json(
        {
          success: false,
          message: 'Postingan tidak ditemukan.',
        },
        { status: 404 }
      )
    }

    if (post.visibility === 'PRIVATE') {
      return NextResponse.json(
        {
          success: false,
          message: 'Postingan pribadi tidak dapat dibagikan.',
        },
        { status: 403 }
      )
    }

    if (post.userId !== senderId) {
      const senderBlock = await db.userBlock.findFirst({
        where: {
          OR: [
            {
              blockerId: senderId,
              blockedId: post.userId,
            },
            {
              blockerId: post.userId,
              blockedId: senderId,
            },
          ],
        },
        select: { id: true },
      })

      if (senderBlock) {
        return NextResponse.json(
          {
            success: false,
            message: 'Postingan tidak tersedia.',
          },
          { status: 403 }
        )
      }

      if (post.visibility === 'FOLLOWERS') {
        const senderFollow = await db.follow.findUnique({
          where: {
            followerId_followingId: {
              followerId: senderId,
              followingId: post.userId,
            },
          },
          select: { id: true },
        })

        if (!senderFollow) {
          return NextResponse.json(
            {
              success: false,
              message: 'Kamu tidak memiliki akses ke postingan ini.',
            },
            { status: 403 }
          )
        }
      }
    }

    const recipients = await db.user.findMany({
      where: {
        id: { in: recipientIds },
        isBanned: false,
      },
      select: {
        id: true,
        username: true,
      },
    })

    if (recipients.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Tidak ada penerima yang valid.',
        },
        { status: 400 }
      )
    }

    let eligibleRecipients = recipients

    if (post.visibility === 'FOLLOWERS') {
      const recipientFollows = await db.follow.findMany({
        where: {
          followingId: post.userId,
          followerId: {
            in: recipients.map((user) => user.id),
          },
        },
        select: {
          followerId: true,
        },
      })

      const followerIds = new Set(
        recipientFollows.map((item) => item.followerId)
      )

      eligibleRecipients = recipients.filter((user) =>
        followerIds.has(user.id)
      )
    }

    if (eligibleRecipients.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Penerima tidak memiliki akses ke postingan ini.',
        },
        { status: 403 }
      )
    }

    const eligibleRecipientIds = eligibleRecipients.map((user) => user.id)
    const eligibleRecipientIdSet = new Set(eligibleRecipientIds)

    const blocks = await db.userBlock.findMany({
      where: {
        OR: [
          {
            blockerId: senderId,
            blockedId: { in: eligibleRecipientIds },
          },
          {
            blockedId: senderId,
            blockerId: { in: eligibleRecipientIds },
          },
          {
            blockerId: post.userId,
            blockedId: { in: eligibleRecipientIds },
          },
          {
            blockedId: post.userId,
            blockerId: { in: eligibleRecipientIds },
          },
        ],
      },
      select: {
        blockerId: true,
        blockedId: true,
      },
    })

    const blockedIds = new Set<string>()

    for (const block of blocks) {
      if (eligibleRecipientIdSet.has(block.blockerId)) {
        blockedIds.add(block.blockerId)
      }
      if (eligibleRecipientIdSet.has(block.blockedId)) {
        blockedIds.add(block.blockedId)
      }
    }

    eligibleRecipients = eligibleRecipients.filter(
      (user) => !blockedIds.has(user.id)
    )

    if (eligibleRecipients.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Tidak ada penerima yang dapat menerima postingan ini.',
        },
        { status: 403 }
      )
    }

    const notificationChecks = await Promise.all(
      eligibleRecipients.map(async (user) => {
        const allowed = await shouldSendNotification(user.id, 'POST_SHARE', new Date(), db)

        return allowed ? user.id : null
      })
    )

    const allowedRecipientIds = notificationChecks.filter(
      (id): id is string => id !== null
    )

    if (allowedRecipientIds.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Penerima belum mengaktifkan notifikasi aktivitas komunitas.',
        },
        { status: 403 }
      )
    }

    const senderName =
      session.user.name?.trim() ||
      session.user.username ||
      'Seseorang'

    const preview = post.content?.trim()
      ? post.content.trim().slice(0, 120)
      : 'Lihat postingan yang dibagikan kepadamu.'

    const result = await db.notification.createMany({
      data: allowedRecipientIds.map((userId) => ({
        userId,
        type: 'POST_SHARE',
        title: 'Postingan dibagikan kepadamu',
        message: `${senderName} membagikan postingan: ${preview}`,
        data: {
          postId: post.id,
          senderId,
        },
      })),
    })

    return NextResponse.json({
      success: true,
      message: `Postingan berhasil dibagikan kepada ${result.count} pengguna.`,
      sharedCount: result.count,
    })
  } catch (error) {
    console.error('SHARE POST ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal membagikan postingan.',
      },
      { status: 500 }
    )
  }
  })
}
    
