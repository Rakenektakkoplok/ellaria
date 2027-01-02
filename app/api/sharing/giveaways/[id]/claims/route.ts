
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'

type RouteContext = {
  params: Promise<{
    id: string
  }>
}

const selectRecipientsSchema = z.object({
  claimIds: z
    .array(z.string().min(1))
    .min(1)
    .max(1000)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'ID klaim tidak boleh duplikat',
    }),
})

export async function GET(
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
    if (!(await isActiveUser(userId))) return NextResponse.json({ success: false, message: 'Akun tidak dapat mengelola giveaway.' }, { status: 403 })
    const giveawayId = routeParams.id

    const giveaway = await db.sharingGiveaway.findUnique({
      where: {
        id: giveawayId,
      },
      select: {
        id: true,
        creatorId: true,
        claimLimit: true,
        status: true,
        createdAt: true,
        inventoryItem: {
          select: {
            id: true,
            name: true,
            type: true,
          },
        },
        _count: {
          select: {
            claims: true,
            deliveries: {
              where: {
                status: { not: 'CANCELLED' },
              },
            },
          },
        },
      },
    })

    if (!giveaway) {
      return NextResponse.json(
        {
          success: false,
          message: 'Giveaway tidak ditemukan',
        },
        { status: 404 }
      )
    }

    if (giveaway.creatorId !== userId) {
      return NextResponse.json(
        {
          success: false,
          message: 'Kamu tidak memiliki akses ke daftar klaim ini',
        },
        { status: 403 }
      )
    }

    const claims = await db.sharingClaim.findMany({
      where: {
        giveawayId,
      },
      orderBy: {
        createdAt: 'asc',
      },
      select: {
        id: true,
        status: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatar: true,
            level: true,
            isBanned: true,
          },
        },
        delivery: {
          select: {
            id: true,
            status: true,
            sentAt: true,
            completedAt: true,
          },
        },
      },
    })

    return NextResponse.json({
      success: true,
      giveaway: {
        id: giveaway.id,
        claimLimit: giveaway.claimLimit,
        status: giveaway.status,
        createdAt: giveaway.createdAt,
        inventoryItem: giveaway.inventoryItem,
        claimCount: giveaway._count.claims,
        selectedCount: giveaway._count.deliveries,
      },
      claims,
    })
  } catch (error) {
    console.error('GET SHARING GIVEAWAY CLAIMS ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil daftar klaim',
      },
      { status: 500 }
    )
  }
  })
}

export async function PATCH(
  req: Request,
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
    if (!(await isActiveUser(userId))) return NextResponse.json({ success: false, message: 'Akun tidak dapat mengelola giveaway.' }, { status: 403 })
    const giveawayId = routeParams.id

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
          message: 'Akun tidak dapat mengelola giveaway',
        },
        { status: 403 }
      )
    }

    const body = await req.json()
    const data = selectRecipientsSchema.parse(body)

    const result = await db.$transaction(
      async (tx) => {
        const giveaway = await tx.sharingGiveaway.findUnique({
          where: {
            id: giveawayId,
          },
          select: {
            id: true,
            creatorId: true,
            status: true,
            inventoryItemId: true,
            inventoryItem: {
              select: { isTransferable: true },
            },
          },
        })

        if (!giveaway) {
          throw new Error('GIVEAWAY_NOT_FOUND')
        }

        if (giveaway.creatorId !== userId) {
          throw new Error('NOT_GIVEAWAY_CREATOR')
        }

        if (giveaway.status !== 'OPEN') {
          throw new Error('GIVEAWAY_NOT_OPEN')
        }

        if (!giveaway.inventoryItem.isTransferable) {
          throw new Error('ITEM_NOT_TRANSFERABLE')
        }

        // Pastikan jumlah penerima yang dipilih tidak melebihi salinan
        // yang benar-benar dimiliki dan belum dialokasikan untuk pengiriman.
        const ownedCopies = await tx.userInventory.findMany({
          where: {
            userId,
            itemId: giveaway.inventoryItemId,
          },
          select: { id: true },
        })
        const copyIds = ownedCopies.map((copy) => copy.id)
        const reservedCopies = copyIds.length
          ? await tx.sharingDelivery.findMany({
              where: {
                userInventoryId: { in: copyIds },
                status: { in: ['READY_TO_SEND', 'SENT'] },
              },
              select: { userInventoryId: true },
            })
          : []
        const reservedCopyIds = new Set(
          reservedCopies
            .map((delivery) => delivery.userInventoryId)
            .filter((id): id is string => Boolean(id))
        )
        // Count every pending delivery for this sender and item, not only
        // this giveaway. Otherwise the same inventory copies could be
        // promised by multiple giveaways before any one is prepared.
        const waitingDeliveries = await tx.sharingDelivery.count({
          where: {
            status: 'WAITING_FOR_ITEM',
            giveaway: {
              is: {
                creatorId: userId,
                inventoryItemId: giveaway.inventoryItemId,
              },
            },
          },
        })
        const availableCapacity =
          ownedCopies.filter((copy) => !reservedCopyIds.has(copy.id)).length -
          waitingDeliveries

        const claims = await tx.sharingClaim.findMany({
          where: {
            id: {
              in: data.claimIds,
            },
            giveawayId,
            status: 'CLAIMED',
          },
          select: {
            id: true,
            userId: true,
            user: {
              select: {
                id: true,
                username: true,
                isBanned: true,
              },
            },
          },
        })

        if (claims.length !== data.claimIds.length) {
          throw new Error('INVALID_CLAIM_SELECTION')
        }

        const eligibleClaims = claims.filter(
          (claim) => !claim.user.isBanned
        )

        if (eligibleClaims.length !== claims.length) {
          throw new Error('CLAIMANT_NOT_AVAILABLE')
        }

        if (eligibleClaims.length > Math.max(0, availableCapacity)) {
          throw new Error('INSUFFICIENT_INVENTORY_COPIES')
        }

        await tx.sharingClaim.updateMany({
          where: {
            id: {
              in: data.claimIds,
            },
            giveawayId,
            status: 'CLAIMED',
          },
          data: {
            status: 'SELECTED',
          },
        })

        const deliveries = []

        for (const claim of eligibleClaims) {
          const delivery = await tx.sharingDelivery.create({
            data: {
              giveawayId,
              claimId: claim.id,
              senderId: userId,
              recipientId: claim.userId,
              status: 'WAITING_FOR_ITEM',
            },
            select: {
              id: true,
              claimId: true,
              recipientId: true,
              status: true,
            },
          })

          deliveries.push({
            ...delivery,
            username: claim.user.username,
          })
        }

        return {
          deliveries,
          selectedCount: deliveries.length,
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    for (const delivery of result.deliveries) {
      try {
        const shouldNotify = await shouldSendNotification(
          delivery.recipientId,
          'SHARING_SELECTED'
        )

        if (shouldNotify) {
          await db.notification.create({
            data: {
              userId: delivery.recipientId,
              type: 'SHARING_SELECTED',
              title: 'Kamu terpilih menerima hadiah',
              message:
                'Creator memilihmu sebagai penerima giveaway. Hadiah sedang menunggu proses pengiriman.',
              data: {
                giveawayId,
                claimId: delivery.claimId,
                deliveryId: delivery.id,
              },
            },
          })
        }
      } catch (notificationError) {
        console.error(
          'SHARING SELECTED NOTIFICATION ERROR:',
          notificationError
        )
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Penerima giveaway berhasil dipilih',
        selectedCount: result.selectedCount,
        deliveries: result.deliveries,
      },
      { status: 200 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          message: 'Daftar penerima tidak valid',
          errors: error.flatten(),
        },
        { status: 400 }
      )
    }

    if (error instanceof Error) {
      const errors: Record<
        string,
        { message: string; status: number }
      > = {
        GIVEAWAY_NOT_FOUND: {
          message: 'Giveaway tidak ditemukan',
          status: 404,
        },
        NOT_GIVEAWAY_CREATOR: {
          message: 'Hanya creator giveaway yang dapat memilih penerima',
          status: 403,
        },
        GIVEAWAY_NOT_OPEN: {
          message: 'Giveaway sudah tidak terbuka untuk pemilihan penerima',
          status: 400,
        },
        INVALID_CLAIM_SELECTION: {
          message: 'Sebagian klaim tidak valid atau sudah diproses',
          status: 409,
        },
        CLAIMANT_NOT_AVAILABLE: {
          message: 'Sebagian pengklaim tidak dapat menerima hadiah',
          status: 409,
        },
        INSUFFICIENT_INVENTORY_COPIES: {
          message: 'Jumlah penerima melebihi salinan item yang tersedia di Inventory. Siapkan item tambahan atau pilih lebih sedikit penerima.',
          status: 409,
        },
        ITEM_NOT_TRANSFERABLE: {
          message: 'Item ini sudah tidak dapat dibagikan.',
          status: 400,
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
            'Data berubah karena permintaan bersamaan. Silakan muat ulang daftar klaim.',
        },
        { status: 409 }
      )
    }

    console.error('SELECT SHARING GIVEAWAY RECIPIENTS ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal memilih penerima giveaway',
      },
      { status: 500 }
    )
  }
  })
}
    
