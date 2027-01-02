
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

type RouteContext = {
  params: Promise<{
    id: string
  }>
}

const publicUserSelect = {
  id: true,
  username: true,
  displayName: true,
  avatar: true,
  role: true,
  level: true,
}

export async function GET(
  _req: Request,
  { params }: RouteContext
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
    const viewerId = session?.user?.id ?? null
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

    const giveaway = await db.sharingGiveaway.findUnique({
      where: {
        id: giveawayId,
      },
      include: {
        creator: {
          select: {
            ...publicUserSelect,
            isBanned: true,
          },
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
              select: publicUserSelect,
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
        claims: {
          where: viewerId
            ? {
                userId: viewerId,
              }
            : {
                userId: '__anonymous_viewer__',
              },
          select: {
            id: true,
            status: true,
            createdAt: true,
          },
          take: 1,
        },
      },
    })

    if (
      !giveaway ||
      !giveaway.post ||
      giveaway.post.visibility !== 'PUBLIC' ||
      giveaway.post.type !== 'SHOP_SHARE' ||
      giveaway.creator.isBanned
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Giveaway tidak ditemukan',
        },
        { status: 404 }
      )
    }

    if (viewerId && giveaway.creatorId !== viewerId) {
      const block = await db.userBlock.findFirst({
        where: {
          OR: [
            {
              blockerId: viewerId,
              blockedId: giveaway.creatorId,
            },
            {
              blockerId: giveaway.creatorId,
              blockedId: viewerId,
            },
          ],
        },
        select: {
          id: true,
        },
      })

      if (block) {
        return NextResponse.json(
          {
            success: false,
            message: 'Giveaway tidak ditemukan',
          },
          { status: 404 }
        )
      }
    }

    const {
      isBanned: _isBanned,
      ...publicCreator
    } = giveaway.creator

    return NextResponse.json({
      success: true,
      giveaway: {
        id: giveaway.id,
        postId: giveaway.postId,
        creatorId: giveaway.creatorId,
        inventoryItemId: giveaway.inventoryItemId,
        claimLimit: giveaway.claimLimit,
        status: giveaway.status,
        createdAt: giveaway.createdAt,
        updatedAt: giveaway.updatedAt,
        creator: publicCreator,
        inventoryItem: giveaway.inventoryItem,
        post: {
          id: giveaway.post.id,
          content: giveaway.post.content,
          mediaUrls: giveaway.post.mediaUrls,
          createdAt: giveaway.post.createdAt,
          user: giveaway.post.user,
          _count: giveaway.post._count,
        },
        claimCount: giveaway._count.claims,
        selectedCount: giveaway._count.deliveries,
        isMine: Boolean(
          viewerId && giveaway.creatorId === viewerId
        ),
        isClaimed: giveaway.claims.length > 0,
        myClaim: giveaway.claims[0] ?? null,
      },
    })
  } catch (error) {
    console.error('GET SHARING GIVEAWAY DETAIL ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil detail giveaway',
      },
      { status: 500 }
    )
  }
  })
}
    
