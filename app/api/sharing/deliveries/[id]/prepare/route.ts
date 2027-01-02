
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
      select: { id: true, isBanned: true },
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

        if (delivery.status !== 'WAITING_FOR_ITEM') {
          throw new Error('DELIVERY_NOT_WAITING')
        }

        if (delivery.recipient.isBanned) {
          throw new Error('RECIPIENT_UNAVAILABLE')
        }

        if (!delivery.giveaway.inventoryItem.isTransferable) {
          throw new Error('ITEM_NOT_TRANSFERABLE')
        }

        const inventoryCopies = await tx.userInventory.findMany({
          where: {
            userId: senderId,
            itemId: delivery.giveaway.inventoryItemId,
          },
          orderBy: {
            acquiredAt: 'asc',
          },
          select: {
            id: true,
          },
        })

        if (inventoryCopies.length === 0) {
          throw new Error('ITEM_NOT_OWNED')
        }

        let availableCopyId: string | null = null

        for (const copy of inventoryCopies) {
          const reservation = await tx.sharingDelivery.findFirst({
            where: {
              userInventoryId: copy.id,
              status: {
                in: ['READY_TO_SEND', 'SENT'],
              },
              id: {
                not: deliveryId,
              },
            },
            select: {
              id: true,
            },
          })

          if (!reservation) {
            availableCopyId = copy.id
            break
          }
        }

        if (!availableCopyId) {
          throw new Error('NO_AVAILABLE_COPY')
        }

        const updated = await tx.sharingDelivery.updateMany({
          where: {
            id: deliveryId,
            senderId,
            status: 'WAITING_FOR_ITEM',
          },
          data: {
            userInventoryId: availableCopyId,
            status: 'READY_TO_SEND',
          },
        })

        if (updated.count !== 1) {
          throw new Error('DELIVERY_CHANGED')
        }

        return {
          deliveryId,
          recipientId: delivery.recipientId,
          recipientUsername: delivery.recipient.username,
          itemName: delivery.giveaway.inventoryItem.name,
          userInventoryId: availableCopyId,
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
        'SHARING_READY_TO_SEND'
      )

      if (shouldNotify) {
        await db.notification.create({
          data: {
            userId: result.recipientId,
            type: 'SHARING_READY_TO_SEND',
            title: 'Hadiah sedang disiapkan',
            message: `Creator telah menyiapkan ${result.itemName} untukmu. Hadiah menunggu proses pengiriman.`,
            data: {
              deliveryId: result.deliveryId,
              itemName: result.itemName,
            },
          },
        })

        notificationSent = true
      }
    } catch (notificationError) {
      console.error(
        'SHARING READY NOTIFICATION ERROR:',
        notificationError
      )
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Item berhasil disiapkan untuk dikirim',
        deliveryId: result.deliveryId,
        recipient: result.recipientUsername,
        itemName: result.itemName,
        status: 'READY_TO_SEND',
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
          message: 'Hanya creator yang memilih penerima yang dapat menyiapkan hadiah',
          status: 403,
        },
        DELIVERY_NOT_WAITING: {
          message: 'Pengiriman ini tidak sedang menunggu item',
          status: 409,
        },
        RECIPIENT_UNAVAILABLE: {
          message: 'Penerima tidak dapat menerima hadiah saat ini',
          status: 409,
        },
        ITEM_NOT_TRANSFERABLE: {
          message: 'Item ini tidak dapat dipindahtangankan',
          status: 400,
        },
        ITEM_NOT_OWNED: {
          message: 'Kamu belum memiliki item ini di inventory',
          status: 400,
        },
        NO_AVAILABLE_COPY: {
          message: 'Semua salinan item ini sedang disiapkan untuk pengiriman lain',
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
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Ada perubahan data bersamaan. Silakan coba lagi',
        },
        { status: 409 }
      )
    }

    console.error('PREPARE SHARING DELIVERY ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal menyiapkan hadiah',
      },
      { status: 500 }
    )
  }
  })
}
    
