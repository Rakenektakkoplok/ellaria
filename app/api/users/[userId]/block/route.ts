
import { NextResponse } from 'next/server'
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
        { success: false, message: 'Anda harus login' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat mengubah pengaturan blokir.' },
        { status: 403 }
      )
    }

    const blockerId = session.user.id
    const blockedId = routeParams.userId

    if (!blockedId || blockedId === blockerId) {
      return NextResponse.json(
        { success: false, message: 'User tidak valid' },
        { status: 400 }
      )
    }

    const target = await db.user.findUnique({
      where: { id: blockedId },
      select: { id: true },
    })

    if (!target) {
      return NextResponse.json(
        { success: false, message: 'User tidak ditemukan' },
        { status: 404 }
      )
    }

    const existingBlock = await db.userBlock.findUnique({
      where: {
        blockerId_blockedId: {
          blockerId,
          blockedId,
        },
      },
    })

    if (existingBlock) {
      return NextResponse.json({
        success: true,
        blocked: true,
        message: 'User sudah diblokir',
      })
    }

    const created = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({ where: { id: blockerId }, select: { isBanned: true } })
      if (!actor || actor.isBanned) throw new Error('BLOCK_ACCESS_REVOKED')

      const currentTarget = await tx.user.findUnique({ where: { id: blockedId }, select: { id: true } })
      if (!currentTarget) throw new Error('BLOCK_TARGET_NOT_FOUND')

      const currentBlock = await tx.userBlock.findUnique({
        where: { blockerId_blockedId: { blockerId, blockedId } },
        select: { id: true },
      })
      if (currentBlock) return false

      await tx.userBlock.create({
        data: {
          blockerId,
          blockedId,
        },
      })

      const follows = await tx.follow.findMany({
        where: {
          OR: [
            { followerId: blockerId, followingId: blockedId },
            { followerId: blockedId, followingId: blockerId },
          ],
        },
        select: {
          followerId: true,
          followingId: true,
        },
      })

      if (follows.length > 0) {
        await tx.follow.deleteMany({
          where: {
            OR: [
              { followerId: blockerId, followingId: blockedId },
              { followerId: blockedId, followingId: blockerId },
            ],
          },
        })

        const blockerFollowing = follows.filter(
          (follow) => follow.followerId === blockerId
        ).length

        const blockedFollowing = follows.filter(
          (follow) => follow.followerId === blockedId
        ).length

        const blockerFollowers = follows.filter(
          (follow) => follow.followingId === blockerId
        ).length

        const blockedFollowers = follows.filter(
          (follow) => follow.followingId === blockedId
        ).length

        if (blockerFollowing > 0) {
          await tx.user.update({
            where: { id: blockerId },
            data: {
              followingCount: { decrement: blockerFollowing },
            },
          })
        }

        if (blockedFollowing > 0) {
          await tx.user.update({
            where: { id: blockedId },
            data: {
              followingCount: { decrement: blockedFollowing },
            },
          })
        }

        if (blockerFollowers > 0) {
          await tx.user.update({
            where: { id: blockerId },
            data: {
              followersCount: { decrement: blockerFollowers },
            },
          })
        }

        if (blockedFollowers > 0) {
          await tx.user.update({
            where: { id: blockedId },
            data: {
              followersCount: { decrement: blockedFollowers },
            },
          })
        }
      }
      return true
    }, { isolationLevel: 'Serializable' })

    return NextResponse.json({
      success: true,
      blocked: true,
      message: created ? 'User berhasil diblokir' : 'User sudah diblokir',
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    if (error instanceof Error && error.message === 'BLOCK_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengubah pengaturan blokir.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'BLOCK_TARGET_NOT_FOUND') {
      return NextResponse.json({ success: false, message: 'User tidak ditemukan.' }, { status: 404 })
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return NextResponse.json({ success: false, message: 'Data blokir berubah. Muat ulang lalu coba lagi.' }, { status: 409 })
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      return NextResponse.json({ success: true, blocked: true, message: 'User sudah diblokir.' }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
    }
    console.error('USER_BLOCK_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal memblokir user' },
      { status: 500 }
    )
  }
  })
}

export async function DELETE(_req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Anda harus login' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat mengubah pengaturan blokir.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const result = await db.userBlock.deleteMany({
      where: {
        blockerId: session.user.id,
        blockedId: routeParams.userId,
      },
    })

    return NextResponse.json({
      success: true,
      blocked: false,
      message: result.count > 0
        ? 'Blokir berhasil dibatalkan'
        : 'User tidak sedang diblokir',
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('USER_UNBLOCK_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal membuka blokir user' },
      { status: 500 }
    )
  }
  })
}

export async function GET(_req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Anda harus login' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat memeriksa pengaturan blokir.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const block = await db.userBlock.findUnique({
      where: {
        blockerId_blockedId: {
          blockerId: session.user.id,
          blockedId: routeParams.userId,
        },
      },
      select: { id: true },
    })

    return NextResponse.json(
      {
        success: true,
        blocked: !!block,
      },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  } catch (error) {
    console.error('USER_BLOCK_STATUS_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal memeriksa status blokir' },
      { status: 500 }
    )
  }
  })
}
