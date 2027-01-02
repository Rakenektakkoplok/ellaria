
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

const createGiveawaySchema = z.object({
  inventoryItemId: z.string().min(1),
  claimLimit: z.number().int().min(1).max(1000),
  content: z.string().max(5000).optional().nullable(),
  mediaUrls: z.array(z.string().url()).max(10).optional().default([]),
})

const creatorSelect = {
  id: true,
  username: true,
  displayName: true,
  avatar: true,
  role: true,
  level: true,
}

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    const viewerId = session?.user?.id

    const { searchParams } = new URL(req.url)
    const limit = Math.min(
      Math.max(Number(searchParams.get('limit')) || 20, 1),
      40
    )
    const cursor = searchParams.get('cursor')

    const blocks = viewerId
      ? await db.userBlock.findMany({
          where: {
            OR: [
              { blockerId: viewerId },
              { blockedId: viewerId },
            ],
          },
          select: {
            blockerId: true,
            blockedId: true,
          },
        })
      : []

    const blockedUserIds = viewerId
      ? blocks.map((block) =>
          block.blockerId === viewerId
            ? block.blockedId
            : block.blockerId
        )
      : []

    const giveaways = await db.sharingGiveaway.findMany({
      where: {
        status: 'OPEN',
        creatorId: { notIn: blockedUserIds },
        creator: {
          is: {
            isBanned: false,
          },
        },
        post: {
          is: {
            visibility: 'PUBLIC',
            type: 'SHOP_SHARE',
          },
        },
      },
      take: limit,
      ...(cursor
        ? {
            skip: 1,
            cursor: { id: cursor },
          }
        : {}),
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        creator: {
          select: creatorSelect,
        },
        inventoryItem: {
          select: {
            id: true,
            name: true,
            description: true,
            type: true,
            itemId: true,
            value: true,
            isTransferable: true,
          },
        },
        post: {
          include: {
            user: {
              select: creatorSelect,
            },
            _count: {
              select: {
                likes: true,
                comments: true,
              },
            },
          },
        },
        _count: {
          select: {
            claims: true,
            deliveries: {
              where: { status: { not: 'CANCELLED' } },
            },
          },
        },
        claims: {
          where: {
            userId: viewerId ?? '',
          },
          select: {
            id: true,
            status: true,
          },
        },
      },
    })

    const results = giveaways.map((giveaway) => ({
      ...giveaway,
      claimCount: giveaway._count.claims,
      selectedCount: giveaway._count.deliveries,
      isClaimed: giveaway.claims.length > 0,
      myClaimStatus: giveaway.claims[0]?.status ?? null,
      isMine: Boolean(
        viewerId && giveaway.creatorId === viewerId
      ),
    }))

    return NextResponse.json({
      success: true,
      giveaways: results,
      nextCursor:
        giveaways.length === limit
          ? giveaways[giveaways.length - 1]?.id ?? null
          : null,
    })
  } catch (error) {
    console.error('GET SHARING GIVEAWAYS ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil daftar giveaway',
      },
      { status: 500 }
    )
  }
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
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
    if (!(await isActiveUser(userId))) return NextResponse.json({ success: false, message: 'Akun tidak dapat membuat giveaway.' }, { status: 403 })
    const body = await req.json()
    const data = createGiveawaySchema.parse(body)

    const content = data.content?.trim() || null
    const mediaUrls = data.mediaUrls

    if (!content && mediaUrls.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Tambahkan tulisan atau gambar untuk giveaway',
        },
        { status: 400 }
      )
    }

    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        isBanned: true,
      },
    })

    if (!user || user.isBanned) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akun tidak dapat membuat giveaway',
        },
        { status: 403 }
      )
    }

    const result = await db.$transaction(
      async (tx) => {
        const inventoryItem = await tx.inventoryItem.findFirst({
          where: {
            id: data.inventoryItemId,
            isTransferable: true,
            userItems: {
              some: {
                userId,
                deliveriesForCopy: {
                  none: {
                    status: {
                      in: ['READY_TO_SEND', 'SENT'],
                    },
                  },
                },
              },
            },
          },
          select: {
            id: true,
          },
        })

        if (!inventoryItem) {
          throw new Error('GIVEAWAY_ITEM_NOT_AVAILABLE')
        }

        const post = await tx.post.create({
          data: {
            userId,
            content,
            mediaUrls,
            type: 'SHOP_SHARE',
            visibility: 'PUBLIC',
          },
        })

        const giveaway = await tx.sharingGiveaway.create({
          data: {
            postId: post.id,
            creatorId: userId,
            inventoryItemId: inventoryItem.id,
            claimLimit: data.claimLimit,
            status: 'OPEN',
          },
          include: {
            creator: {
              select: creatorSelect,
            },
            inventoryItem: {
              select: {
                id: true,
                name: true,
                description: true,
                type: true,
                itemId: true,
                value: true,
                isTransferable: true,
              },
            },
            post: {
              include: {
                user: {
                  select: creatorSelect,
                },
                _count: {
                  select: {
                    likes: true,
                    comments: true,
                  },
                },
              },
            },
            _count: {
              select: {
                claims: true,
                deliveries: true,
              },
            },
          },
        })

        return giveaway
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    return NextResponse.json(
      {
        success: true,
        message: 'Giveaway berhasil dibuat',
        giveaway: {
          ...result,
          claimCount: 0,
          selectedCount: 0,
          isClaimed: false,
          myClaimStatus: null,
          isMine: true,
        },
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          message: 'Data giveaway tidak valid',
          errors: error.flatten(),
        },
        { status: 400 }
      )
    }

    if (
      error instanceof Error &&
      error.message === 'GIVEAWAY_ITEM_NOT_AVAILABLE'
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Tidak ada salinan item yang tersedia. Item mungkin sedang disiapkan untuk pengiriman.',
        },
        { status: 400 }
      )
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Data inventory berubah bersamaan. Silakan coba lagi.',
        },
        { status: 409 }
      )
    }

    console.error('CREATE SHARING GIVEAWAY ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal membuat giveaway',
      },
      { status: 500 }
    )
  }
  })
}
    
