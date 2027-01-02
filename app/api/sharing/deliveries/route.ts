
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

const MAX_LIMIT = 50

export async function GET(req: NextRequest) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    const userId = session.user.id
    if (!(await isActiveUser(userId))) return NextResponse.json({ success: false, message: 'Akun tidak dapat melakukan tindakan ini.' }, { status: 403 })
    const searchParams = req.nextUrl.searchParams

    const direction = searchParams.get('direction') ?? 'all'
    const cursor = searchParams.get('cursor')
    const rawLimit = Number(searchParams.get('limit') ?? 20)

    if (!['all', 'incoming', 'outgoing'].includes(direction)) {
      return NextResponse.json(
        { success: false, message: 'Jenis riwayat tidak valid' },
        { status: 400 }
      )
    }

    if (
      !Number.isInteger(rawLimit) ||
      rawLimit < 1
    ) {
      return NextResponse.json(
        { success: false, message: 'Jumlah data tidak valid' },
        { status: 400 }
      )
    }

    const limit = Math.min(rawLimit, MAX_LIMIT)

    const ownershipFilter =
      direction === 'incoming'
        ? { recipientId: userId }
        : direction === 'outgoing'
          ? { senderId: userId }
          : {
              OR: [
                { senderId: userId },
                { recipientId: userId },
              ],
            }

    if (cursor) {
      const cursorDelivery = await db.sharingDelivery.findFirst({
        where: {
          id: cursor,
          ...ownershipFilter,
        },
        select: {
          id: true,
        },
      })

      if (!cursorDelivery) {
        return NextResponse.json(
          { success: false, message: 'Cursor riwayat tidak valid' },
          { status: 400 }
        )
      }
    }

    const deliveries = await db.sharingDelivery.findMany({
      where: ownershipFilter,
      orderBy: [
        { createdAt: 'desc' },
        { id: 'desc' },
      ],
      take: limit + 1,
      ...(cursor
        ? {
            cursor: { id: cursor },
            skip: 1,
          }
        : {}),
      select: {
        id: true,
        giveawayId: true,
        claimId: true,
        senderId: true,
        recipientId: true,
        userInventoryId: true,
        inventoryTransferId: true,
        status: true,
        sentAt: true,
        completedAt: true,
        createdAt: true,
        updatedAt: true,

        sender: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatar: true,
          },
        },

        recipient: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatar: true,
          },
        },

        giveaway: {
          select: {
            id: true,
            postId: true,
            status: true,
            inventoryItem: {
              select: {
                id: true,
                name: true,
                description: true,
                type: true,
                itemId: true,
                value: true,
              },
            },
          },
        },

        claim: {
          select: {
            id: true,
            status: true,
            createdAt: true,
          },
        },

        inventoryTransfer: {
          select: {
            id: true,
            transferredAt: true,
          },
        },
      },
    })

    const hasMore = deliveries.length > limit
    const results = hasMore
      ? deliveries.slice(0, limit)
      : deliveries

    const nextCursor = hasMore
      ? results[results.length - 1]?.id ?? null
      : null

    const formattedDeliveries = results.map((delivery) => ({
      ...delivery,
      direction:
        delivery.senderId === userId
          ? 'outgoing'
          : 'incoming',
      isIncoming: delivery.recipientId === userId,
      isOutgoing: delivery.senderId === userId,
    }))

    return NextResponse.json(
      {
        success: true,
        deliveries: formattedDeliveries,
        pagination: {
          limit,
          hasMore,
          nextCursor,
        },
      },
      { status: 200 }
    )
  } catch (error) {
    console.error('GET SHARING DELIVERIES ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil riwayat hadiah',
      },
      { status: 500 }
    )
  }
  })
}
    
