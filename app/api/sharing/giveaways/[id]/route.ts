
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'

type RouteContext = {
  params: Promise<{
    id: string
  }>
}

const actionSchema = z.object({
  action: z.enum(['CLOSE', 'CANCEL']),
})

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
    const data = actionSchema.parse(body)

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
            claimLimit: true,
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

        const pendingClaims = await tx.sharingClaim.findMany({
          where: {
            giveawayId,
            status: 'CLAIMED',
          },
          select: {
            id: true,
            userId: true,
            user: {
              select: {
                username: true,
              },
            },
          },
        })

        const nextStatus =
          data.action === 'CLOSE' ? 'CLOSED' : 'CANCELLED'

        const nextClaimStatus =
          data.action === 'CLOSE' ? 'NOT_SELECTED' : 'CANCELLED'

        const affectedClaims = pendingClaims.map((claim) => ({
          id: claim.id,
          userId: claim.userId,
          username: claim.user.username,
        }))

        // A cancellation must also release selected deliveries that have
        // not been sent yet. SENT deliveries are intentionally preserved:
        // ownership has already moved to the recipient.
        if (data.action === 'CANCEL') {
          const unsentDeliveries = await tx.sharingDelivery.findMany({
            where: {
              giveawayId,
              status: { in: ['WAITING_FOR_ITEM', 'READY_TO_SEND'] },
            },
            select: {
              claimId: true,
              recipientId: true,
              recipient: {
                select: { username: true },
              },
            },
          })

          await tx.sharingDelivery.updateMany({
            where: {
              giveawayId,
              status: { in: ['WAITING_FOR_ITEM', 'READY_TO_SEND'] },
            },
            data: {
              status: 'CANCELLED',
            },
          })

          const selectedClaimIds = unsentDeliveries.map(
            (delivery) => delivery.claimId
          )

          if (selectedClaimIds.length > 0) {
            await tx.sharingClaim.updateMany({
              where: {
                id: { in: selectedClaimIds },
                giveawayId,
                status: 'SELECTED',
              },
              data: {
                status: 'CANCELLED',
              },
            })
          }

          affectedClaims.push(
            ...unsentDeliveries.map((delivery) => ({
              id: delivery.claimId,
              userId: delivery.recipientId,
              username: delivery.recipient.username,
            }))
          )
        }

        await tx.sharingGiveaway.update({
          where: {
            id: giveawayId,
          },
          data: {
            status: nextStatus,
          },
        })

        if (pendingClaims.length > 0) {
          await tx.sharingClaim.updateMany({
            where: {
              giveawayId,
              status: 'CLAIMED',
            },
            data: {
              status: nextClaimStatus,
            },
          })
        }

        return {
          giveawayId,
          status: nextStatus,
          claimStatus: nextClaimStatus,
          affectedClaims,
          affectedCount: affectedClaims.length,
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    const notificationType =
      data.action === 'CLOSE'
        ? 'SHARING_NOT_SELECTED'
        : 'SHARING_CANCELLED'

    const notificationTitle =
      data.action === 'CLOSE'
        ? 'Giveaway telah ditutup'
        : 'Giveaway telah dibatalkan'

    const notificationMessage =
      data.action === 'CLOSE'
        ? 'Giveaway telah ditutup oleh creator. Kamu belum terpilih sebagai penerima.'
        : 'Giveaway telah dibatalkan oleh creator. Klaimmu tidak dilanjutkan.'

    let notificationCount = 0

    for (const claim of result.affectedClaims) {
      try {
        const shouldNotify = await shouldSendNotification(
          claim.userId,
          notificationType
        )

        if (!shouldNotify) {
          continue
        }

        await db.notification.create({
          data: {
            userId: claim.userId,
            type: notificationType,
            title: notificationTitle,
            message: notificationMessage,
            data: {
              giveawayId,
              claimId: claim.id,
              action: data.action,
            },
          },
        })

        notificationCount += 1
      } catch (notificationError) {
        console.error(
          'SHARING GIVEAWAY STATUS NOTIFICATION ERROR:',
          notificationError
        )
      }
    }

    return NextResponse.json(
      {
        success: true,
        message:
          data.action === 'CLOSE'
            ? 'Giveaway berhasil ditutup'
            : 'Giveaway berhasil dibatalkan',
        giveawayId: result.giveawayId,
        status: result.status,
        updatedClaimStatus: result.claimStatus,
        affectedClaims: result.affectedCount,
        notificationsSent: notificationCount,
      },
      { status: 200 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          message: 'Tindakan tidak valid. Gunakan CLOSE atau CANCEL.',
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
          message: 'Hanya creator giveaway yang dapat mengubah statusnya',
          status: 403,
        },
        GIVEAWAY_NOT_OPEN: {
          message: 'Giveaway sudah ditutup atau dibatalkan sebelumnya',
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
          message: 'Data berubah karena permintaan bersamaan. Silakan coba lagi.',
        },
        { status: 409 }
      )
    }

    console.error('UPDATE SHARING GIVEAWAY STATUS ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengubah status giveaway',
      },
      { status: 500 }
    )
  }
  })
}
    
