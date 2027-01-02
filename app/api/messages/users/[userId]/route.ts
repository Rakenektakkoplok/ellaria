
import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

type Context = {
  params: Promise<{
    userId: string
  }>
}

export async function POST(_req: Request, { params }: Context) {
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

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json({ success: false, message: 'Akun Anda dibatasi.' }, { status: 403 })
    }

    const currentUserId = session.user.id
    const targetUserId = routeParams.userId

    if (!targetUserId || targetUserId === currentUserId) {
      return NextResponse.json(
        { success: false, message: 'Pengguna tidak valid' },
        { status: 400 }
      )
    }

    const targetUser = await db.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatar: true,
        lastActiveAt: true,
        isBanned: true,
      },
    })

    if (!targetUser || targetUser.isBanned) {
      return NextResponse.json(
        { success: false, message: 'Pengguna tidak tersedia' },
        { status: 404 }
      )
    }

    let conversation = null

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        conversation = await db.$transaction(
          async (tx) => {
            const blocked = await tx.userBlock.findFirst({
              where: {
                OR: [
                  {
                    blockerId: currentUserId,
                    blockedId: targetUserId,
                  },
                  {
                    blockerId: targetUserId,
                    blockedId: currentUserId,
                  },
                ],
              },
              select: { id: true },
            })

            if (blocked) {
              throw new Error('DM_BLOCKED')
            }

            const existing = await tx.conversation.findFirst({
              where: {
                participants: {
                  some: { userId: currentUserId },
                  every: {
                    userId: {
                      in: [currentUserId, targetUserId],
                    },
                  },
                },
              },
              include: {
                participants: {
                  include: {
                    user: {
                      select: {
                        id: true,
                        username: true,
                        displayName: true,
                        avatar: true,
                        lastActiveAt: true,
                      },
                    },
                  },
                },
                streak: true,
              },
            })

            if (
              existing &&
              existing.participants.length === 2 &&
              existing.participants.some(
                (participant) => participant.userId === targetUserId
              )
            ) {
              if (existing.requestStatus === 'DECLINED') {
                throw new Error('DM_REQUEST_DECLINED')
              }
              return existing
            }

            return tx.conversation.create({
              data: {
                requestStatus: 'PENDING',
                requesterId: currentUserId,
                participants: {
                  create: [
                    { userId: currentUserId },
                    { userId: targetUserId },
                  ],
                },
              },
              include: {
                participants: {
                  include: {
                    user: {
                      select: {
                        id: true,
                        username: true,
                        displayName: true,
                        avatar: true,
                        lastActiveAt: true,
                      },
                    },
                  },
                },
                streak: true,
              },
            })
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          }
        )

        break
      } catch (error) {
        if (error instanceof Error && error.message === 'DM_REQUEST_DECLINED') {
          return NextResponse.json(
            { success: false, message: 'Permintaan pesan sebelumnya ditolak oleh pengguna ini.' },
            { status: 403 }
          )
        }

        if (error instanceof Error && error.message === 'DM_BLOCKED') {
          return NextResponse.json(
            {
              success: false,
              message: 'DM tidak dapat dibuka karena ada pembatasan blokir',
            },
            { status: 403 }
          )
        }

        const isSerializationConflict =
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          error.code === 'P2034'

        if (!isSerializationConflict || attempt === 2) {
          throw error
        }
      }
    }

    if (!conversation) {
      throw new Error('Gagal membuat percakapan')
    }

    return NextResponse.json({
      success: true,
      data: conversation,
    })
  } catch (error) {
    console.error('OPEN_DIRECT_CONVERSATION_ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal membuka percakapan',
      },
      { status: 500 }
    )
  }
  })
}
    
