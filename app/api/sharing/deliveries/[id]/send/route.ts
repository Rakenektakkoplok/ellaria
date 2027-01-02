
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
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    const senderId = session.user.id
    if (!(await isActiveUser(senderId))) return NextResponse.json({ success: false, message: 'Akun tidak dapat mengirim hadiah.' }, { status: 403 })
    const deliveryId = routeParams.id

    if (!deliveryId) {
      return NextResponse.json(
        { success: false, message: 'ID pengiriman tidak valid' },
        { status: 400 }
      )
    }

    const sender = await db.user.findUnique({
      where: { id: senderId },
      select: {
        id: true,
        isBanned: true,
      },
    })

    if (!sender || sender.isBanned) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat mengirim hadiah' },
        { status: 403 }
      )
    }

    const result = await db.$transaction(
      async (tx) => {
        const delivery = await tx.sharingDelivery.findUnique({
          where: { id: deliveryId },
          include: {
            giveaway: {
              include: {
                inventoryItem: true,
              },
            },
            claim: {
              select: {
                id: true,
                status: true,
              },
            },
            recipient: {
              select: {
                id: true,
                username: true,
                isBanned: true,
              },
            },
          },
        })

        if (!delivery) {
          throw new Error('DELIVERY_NOT_FOUND')
        }

        if (delivery.senderId !== senderId) {
          throw new Error('NOT_DELIVERY_SENDER')
        }

        if (delivery.status !== 'READY_TO_SEND') {
          throw new Error('DELIVERY_NOT_READY')
        }

        if (delivery.claim.status !== 'SELECTED') {
          throw new Error('CLAIM_NOT_SELECTED')
        }

        if (delivery.recipient.isBanned) {
          throw new Error('RECIPIENT_UNAVAILABLE')
        }

        if (delivery.giveaway.creatorId !== senderId) {
          throw new Error('NOT_GIVEAWAY_CREATOR')
        }

        if (!delivery.userInventoryId) {
          throw new Error('INVENTORY_COPY_MISSING')
        }

        if (!delivery.giveaway.inventoryItem.isTransferable) {
          throw new Error('ITEM_NOT_TRANSFERABLE')
        }

        const blocked = await tx.userBlock.findFirst({
          where: {
            OR: [
              {
                blockerId: senderId,
                blockedId: delivery.recipientId,
              },
              {
                blockerId: delivery.recipientId,
                blockedId: senderId,
              },
            ],
          },
          select: { id: true },
        })

        if (blocked) {
          throw new Error('USERS_BLOCKED')
        }

        const inventoryCopy = await tx.userInventory.findFirst({
          where: {
            id: delivery.userInventoryId,
            userId: senderId,
            itemId: delivery.giveaway.inventoryItemId,
          },
          select: {
            id: true,
          },
        })

        if (!inventoryCopy) {
          throw new Error('INVENTORY_COPY_UNAVAILABLE')
        }

        const existingTransfer = await tx.inventoryTransfer.findFirst({
          where: {
            userInventoryId: inventoryCopy.id,
          },
          select: {
            id: true,
          },
        })

        if (existingTransfer) {
          throw new Error('ITEM_ALREADY_TRANSFERRED')
        }

        const transfer = await tx.inventoryTransfer.create({
          data: {
            senderId,
            recipientId: delivery.recipientId,
            userInventoryId: inventoryCopy.id,
            giveawayId: delivery.giveawayId,
          },
        })

        const movedCopy = await tx.userInventory.updateMany({
          where: {
            id: inventoryCopy.id,
            userId: senderId,
          },
          data: {
            userId: delivery.recipientId,
            isActive: false,
            acquiredAt: new Date(),
          },
        })

        if (movedCopy.count !== 1) {
          throw new Error('INVENTORY_TRANSFER_FAILED')
        }

        const updatedDelivery = await tx.sharingDelivery.updateMany({
          where: {
            id: deliveryId,
            senderId,
            status: 'READY_TO_SEND',
            userInventoryId: inventoryCopy.id,
            inventoryTransferId: null,
          },
          data: {
            status: 'SENT',
            inventoryTransferId: transfer.id,
            sentAt: new Date(),
          },
        })

        if (updatedDelivery.count !== 1) {
          throw new Error('DELIVERY_CHANGED')
        }

        return {
          deliveryId,
          transferId: transfer.id,
          recipientId: delivery.recipientId,
          recipientUsername: delivery.recipient.username,
          itemName: delivery.giveaway.inventoryItem.name,
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    let notificationSent = false

    try {
      const shouldNotify = await shouldSendNotification(
        result.recipientId,
        'SHARING_SENT'
      )

      if (shouldNotify) {
        await db.notification.create({
          data: {
            userId: result.recipientId,
            type: 'SHARING_SENT',
            title: 'Hadiah berhasil dikirim',
            message: `Kamu menerima ${result.itemName} dari creator.`,
            data: {
              deliveryId: result.deliveryId,
              transferId: result.transferId,
              itemName: result.itemName,
            },
          },
        })

        notificationSent = true
      }
    } catch (notificationError) {
      console.error(
        'SHARING SENT NOTIFICATION ERROR:',
        notificationError
      )
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Hadiah berhasil dikirim',
        deliveryId: result.deliveryId,
        transferId: result.transferId,
        recipient: result.recipientUsername,
        itemName: result.itemName,
        status: 'SENT',
        notificationSent,
      },
      { status: 200 }
    )
  } catch (error) {
    if (error instanceof Error) {
      const errors: Record<
        string,
        { message: string; status: number }
      > = {
        DELIVERY_NOT_FOUND: {
          message: 'Data pengiriman tidak ditemukan',
          status: 404,
        },
        NOT_DELIVERY_SENDER: {
          message: 'Hanya creator pengirim yang dapat mengirim hadiah ini',
          status: 403,
        },
        DELIVERY_NOT_READY: {
          message: 'Hadiah belum siap dikirim',
          status: 409,
        },
        CLAIM_NOT_SELECTED: {
          message: 'Penerima belum dipilih untuk hadiah ini',
          status: 409,
        },
        RECIPIENT_UNAVAILABLE: {
          message: 'Penerima tidak dapat menerima hadiah saat ini',
          status: 409,
        },
        NOT_GIVEAWAY_CREATOR: {
          message: 'Pengirim bukan creator giveaway ini',
          status: 403,
        },
        INVENTORY_COPY_MISSING: {
          message: 'Salinan item untuk pengiriman tidak ditemukan',
          status: 409,
        },
        ITEM_NOT_TRANSFERABLE: {
          message: 'Item ini tidak dapat dipindahtangankan',
          status: 400,
        },
        USERS_BLOCKED: {
          message: 'Pengiriman tidak dapat dilakukan karena hubungan blokir',
          status: 403,
        },
        INVENTORY_COPY_UNAVAILABLE: {
          message: 'Salinan item tidak lagi tersedia di inventory kamu',
          status: 409,
        },
        ITEM_ALREADY_TRANSFERRED: {
          message: 'Item ini sudah pernah dipindahtangankan',
          status: 409,
        },
        INVENTORY_TRANSFER_FAILED: {
          message: 'Gagal memindahkan kepemilikan item',
          status: 409,
        },
        DELIVERY_CHANGED: {
          message: 'Status pengiriman berubah. Silakan muat ulang',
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
      (error.code === 'P2034' || error.code === 'P2002')
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Pengiriman sedang diproses atau sudah berubah. Silakan muat ulang',
        },
        { status: 409 }
      )
    }

    console.error('SEND SHARING DELIVERY ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengirim hadiah',
      },
      { status: 500 }
    )
  }
  })
}
    
