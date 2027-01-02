
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'

type RouteContext = {
  params: Promise<{
    id: string
  }>
}

export async function POST(
  _req: Request,
  { params }: RouteContext
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      )
    }

    const userId = session.user.id
    if (!(await isActiveUser(userId))) return NextResponse.json({ success: false, message: 'Akun tidak dapat mengikuti giveaway.' }, { status: 403 })
    const giveawayId = routeParams.id

    if (!giveawayId) {
      return NextResponse.json(
        {
          success: false,
          message: 'ID giveaway tidak valid',
        },
        { status: 400 }
      )
    }

    const user = await db.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        username: true,
        isBanned: true,
      },
    })

    if (!user || user.isBanned) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akun tidak dapat mengikuti giveaway',
        },
        { status: 403 }
      )
    }

    const result = await db.$transaction(
      async (tx) => {
        const giveaway = await tx.sharingGiveaway.findUnique({
          where: {
            id: giveawayId,
          },
          include: {
            post: {
              select: {
                visibility: true,
                type: true,
              },
            },
            creator: {
              select: {
                id: true,
                username: true,
                isBanned: true,
              },
            },
          },
        })

        if (!giveaway || !giveaway.post) {
          throw new Error('GIVEAWAY_NOT_FOUND')
        }

        if (
          giveaway.status !== 'OPEN' ||
          giveaway.post.visibility !== 'PUBLIC' ||
          giveaway.post.type !== 'SHOP_SHARE' ||
          giveaway.creator.isBanned
        ) {
          throw new Error('GIVEAWAY_NOT_AVAILABLE')
        }

        if (giveaway.creatorId === userId) {
          throw new Error('CANNOT_CLAIM_OWN_GIVEAWAY')
        }

        const existingClaim = await tx.sharingClaim.findUnique({
          where: {
            giveawayId_userId: {
              giveawayId,
              userId,
            },
          },
          select: {
            id: true,
          },
        })

        if (existingClaim) {
          throw new Error('ALREADY_CLAIMED')
        }

        const blocks = await tx.userBlock.findFirst({
          where: {
            OR: [
              {
                blockerId: userId,
                blockedId: giveaway.creatorId,
              },
              {
                blockerId: giveaway.creatorId,
                blockedId: userId,
              },
            ],
          },
          select: {
            id: true,
          },
        })

        if (blocks) {
          throw new Error('USER_BLOCKED')
        }

        const claimCount = await tx.sharingClaim.count({
          where: {
            giveawayId,
          },
        })

        if (claimCount >= giveaway.claimLimit) {
          throw new Error('GIVEAWAY_FULL')
        }

        const claim = await tx.sharingClaim.create({
          data: {
            giveawayId,
            userId,
            status: 'CLAIMED',
          },
          select: {
            id: true,
            giveawayId: true,
            userId: true,
            status: true,
            createdAt: true,
          },
        })

        return {
          claim,
          creatorId: giveaway.creatorId,
          claimCount: claimCount + 1,
          claimLimit: giveaway.claimLimit,
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    try {
      const shouldNotify = await shouldSendNotification(
        result.creatorId,
        'SHARING_CLAIM'
      )

      if (shouldNotify) {
        await db.notification.create({
          data: {
            userId: result.creatorId,
            type: 'SHARING_CLAIM',
            title: 'Klaim giveaway baru',
            message: `@${user.username} mengklaim giveaway milikmu.`,
            data: {
              giveawayId,
              claimId: result.claim.id,
              claimantId: userId,
              username: user.username,
            },
          },
        })
      }
    } catch (notificationError) {
      console.error(
        'SHARING CLAIM NOTIFICATION ERROR:',
        notificationError
      )
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Klaim giveaway berhasil',
        claim: result.claim,
        claimCount: result.claimCount,
        claimLimit: result.claimLimit,
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof Error) {
      const errors: Record<
        string,
        { message: string; status: number }
      > = {
        GIVEAWAY_NOT_FOUND: {
          message: 'Giveaway tidak ditemukan',
          status: 404,
        },
        GIVEAWAY_NOT_AVAILABLE: {
          message: 'Giveaway sudah tidak tersedia',
          status: 400,
        },
        CANNOT_CLAIM_OWN_GIVEAWAY: {
          message: 'Kamu tidak dapat mengklaim giveaway sendiri',
          status: 400,
        },
        ALREADY_CLAIMED: {
          message: 'Kamu sudah mengklaim giveaway ini',
          status: 409,
        },
        USER_BLOCKED: {
          message: 'Klaim tidak dapat dilakukan karena pembatasan akun',
          status: 403,
        },
        GIVEAWAY_FULL: {
          message: 'Kuota klaim giveaway sudah penuh',
          status: 409,
        },
      }

      const knownError = errors[error.message]

      if (knownError) {
        return NextResponse.json(
          {
            success: false,
            message: knownError.message,
          },
          { status: knownError.status }
        )
      }
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === 'P2002' || error.code === 'P2034')
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            error.code === 'P2002'
              ? 'Kamu sudah mengklaim giveaway ini'
              : 'Terjadi benturan permintaan. Silakan coba lagi.',
        },
        { status: 409 }
      )
    }

    console.error('CLAIM SHARING GIVEAWAY ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengklaim giveaway',
      },
      { status: 500 }
    )
  }
  })
}
    
