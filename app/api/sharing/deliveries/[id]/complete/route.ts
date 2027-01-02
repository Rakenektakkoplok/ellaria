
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

    const recipientId = session.user.id
    if (!(await isActiveUser(recipientId))) return NextResponse.json({ success: false, message: 'Akun tidak dapat mengonfirmasi hadiah.' }, { status: 403 })
    const deliveryId = routeParams.id

    if (!deliveryId) {
      return NextResponse.json(
        { success: false, message: 'ID pengiriman tidak valid' },
        { status: 400 }
      )
    }

    const recipient = await db.user.findUnique({
      where: { id: recipientId },
      select: {
        id: true,
        isBanned: true,
      },
    })

    if (!recipient || recipient.isBanned) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat mengonfirmasi hadiah' },
        { status: 403 }
      )
    }

    const result = await db.$transaction(
      async (tx) => {
        const delivery = await tx.sharingDelivery.findUnique({
          where: { id: deliveryId },
          include: {
            giveaway: {
              select: {
                id: true,
                status: true,
              },
            },
            sender: {
              select: {
                id: true,
                username: true,
                isBanned: true,
              },
            },
            recipient: {
              select: {
                id: true,
              },
            },
          },
        })

        if (!delivery) {
          throw new Error('DELIVERY_NOT_FOUND')
        }

        if (delivery.recipientId !== recipientId) {
          throw new Error('NOT_DELIVERY_RECIPIENT')
        }

        if (delivery.status !== 'SENT') {
          throw new Error('DELIVERY_NOT_SENT')
        }

        if (!delivery.inventoryTransferId) {
          throw new Error('TRANSFER_NOT_FOUND')
        }

        const transfer = await tx.inventoryTransfer.findFirst({
          where: {
            id: delivery.inventoryTransferId,
            senderId: delivery.senderId,
            recipientId,
          },
          select: {
            id: true,
            userInventoryId: true,
          },
        })

        if (!transfer) {
          throw new Error('TRANSFER_INVALID')
        }

        const inventoryCopy = await tx.userInventory.findFirst({
          where: {
            id: transfer.userInventoryId,
            userId: recipientId,
          },
          select: {
            id: true,
          },
        })

        if (!inventoryCopy) {
          throw new Error('ITEM_NOT_RECEIVED')
        }

        const updated = await tx.sharingDelivery.updateMany({
          where: {
            id: deliveryId,
            recipientId,
            status: 'SENT',
            inventoryTransferId: transfer.id,
          },
          data: {
            status: 'COMPLETED',
            completedAt: new Date(),
          },
        })

        if (updated.count !== 1) {
          throw new Error('DELIVERY_CHANGED')
        }

        const unfinishedDeliveries =
          await tx.sharingDelivery.count({
            where: {
              giveawayId: delivery.giveawayId,
              status: {
                notIn: ['COMPLETED', 'CANCELLED'],
              },
            },
          })

        let giveawayCompleted = false

        if (
          unfinishedDeliveries === 0 &&
          delivery.giveaway.status !== 'CANCELLED'
        ) {
          const completed = await tx.sharingGiveaway.updateMany({
            where: {
              id: delivery.giveawayId,
              status: {
                in: ['OPEN', 'CLOSED'],
              },
            },
            data: {
              status: 'COMPLETED',
            },
          })

          giveawayCompleted = completed.count === 1
        }

        return {
          deliveryId,
          senderId: delivery.senderId,
          senderUsername: delivery.sender.username,
          giveawayId: delivery.giveawayId,
          giveawayCompleted,
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    let notificationSent = false

    try {
      const shouldNotify = await shouldSendNotification(
        result.senderId,
        'SHARING_COMPLETED'
      )

      if (shouldNotify) {
        await db.notification.create({
          data: {
            userId: result.senderId,
            type: 'SHARING_COMPLETED',
            title: 'Hadiah telah diterima',
            message: `@${result.senderUsername} telah mengonfirmasi penerimaan hadiah.`,
            data: {
              deliveryId: result.deliveryId,
              giveawayId: result.giveawayId,
            },
          },
        })

        notificationSent = true
      }
    } catch (notificationError) {
      console.error(
        'SHARING COMPLETED NOTIFICATION ERROR:',
        notificationError
      )
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Penerimaan hadiah berhasil dikonfirmasi',
        deliveryId: result.deliveryId,
        status: 'COMPLETED',
        giveawayCompleted: result.giveawayCompleted,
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
        NOT_DELIVERY_RECIPIENT: {
          message: 'Hanya penerima hadiah yang dapat mengonfirmasi',
          status: 403,
        },
        DELIVERY_NOT_SENT: {
          message: 'Hadiah belum dikirim atau sudah dikonfirmasi',
          status: 409,
        },
        TRANSFER_NOT_FOUND: {
          message: 'Riwayat transfer hadiah tidak ditemukan',
          status: 409,
        },
        TRANSFER_INVALID: {
          message: 'Data transfer hadiah tidak valid',
          status: 409,
        },
        ITEM_NOT_RECEIVED: {
          message: 'Item belum tersedia di inventory penerima',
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
          message: 'Konfirmasi sedang diproses. Silakan muat ulang',
        },
        { status: 409 }
      )
    }

    console.error('COMPLETE SHARING DELIVERY ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengonfirmasi penerimaan hadiah',
      },
      { status: 500 }
    )
  }
  })
}
    
