import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import type { PrismaClient } from '@prisma/client'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

const headers = { 'Cache-Control': 'private, no-store, max-age=0' }

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers })
}

async function getGroup(id: string, userId: string, db: PrismaClient) {
  return db.conversation.findFirst({
    where: {
      id,
      isGroup: true,
      participants: { some: { userId } },
    },
    include: {
      participants: {
        orderBy: { joinedAt: 'asc' },
        include: {
          user: {
            select: { id: true, username: true, displayName: true, avatar: true },
          },
        },
      },
    },
  })
}

type GroupRecord = NonNullable<Awaited<ReturnType<typeof getGroup>>>

function membersOf(group: GroupRecord) {
  return group.participants.map((participant) => ({
    ...participant.user,
    role: participant.role,
    isOwner: participant.userId === creatorIdOf(group),
  }))
}

function creatorIdOf(group: GroupRecord) {
  return group.createdById || group.participants[0]?.userId || null
}

function isGroupAdmin(group: GroupRecord, userId: string) {
  return creatorIdOf(group) === userId ||
    group.participants.some((participant) => participant.userId === userId && participant.role === 'ADMIN')
}

export async function GET(_req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
    const userId = session?.user?.id
    if (!userId) return json({ success: false, message: 'Silakan login terlebih dahulu.' }, 401)
    if (!(await isActiveUser(userId, db))) return json({ success: false, message: 'Akun Anda dibatasi.' }, 403)

    const group = await getGroup(routeParams.id, userId, db)
    if (!group) return json({ success: false, message: 'Grup tidak ditemukan atau akses ditolak.' }, 404)

    return json({
      success: true,
      data: {
        id: group.id,
        groupName: group.groupName,
        createdById: group.createdById,
        members: group.participants.map((participant) => ({
          ...participant.user,
          role: participant.role,
          isOwner: participant.userId === creatorIdOf(group),
        })),
        memberCount: group.participants.length,
      },
    })
  } catch (error) {
    console.error('GET_GROUP_DETAILS_ERROR:', error)
    return json({ success: false, message: 'Gagal memuat info grup.' }, 500)
  }
  })
}

export async function PATCH(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
    const userId = session?.user?.id
    if (!userId) return json({ success: false, message: 'Silakan login terlebih dahulu.' }, 401)
    if (!(await isActiveUser(userId, db))) return json({ success: false, message: 'Akun Anda dibatasi.' }, 403)

    const body: unknown = await req.json().catch(() => null)
    const payload = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {}
    const action = typeof payload.action === 'string' ? payload.action : 'rename'
    const username = typeof payload.username === 'string' ? payload.username.trim().replace(/^@/, '') : ''
    const name = typeof payload.name === 'string' ? payload.name.trim() : ''

    const result = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({ where: { id: userId }, select: { isBanned: true } })
      if (!actor || actor.isBanned) throw new Error('GROUP_ACCESS_REVOKED')

      const currentGroup = await tx.conversation.findFirst({
        where: { id: routeParams.id, isGroup: true, participants: { some: { userId } } },
        include: {
          participants: {
            orderBy: { joinedAt: 'asc' },
            include: { user: { select: { id: true, username: true, displayName: true, avatar: true } } },
          },
        },
      })
      if (!currentGroup) throw new Error('GROUP_ACCESS_REVOKED')

      const ownerId = currentGroup.createdById || currentGroup.participants[0]?.userId
      if (ownerId !== userId) throw new Error('GROUP_OWNER_REQUIRED')

      if (action === 'promoteAdmin' || action === 'demoteAdmin' || action === 'transferOwnership') {
        if (!username) throw new Error('GROUP_TARGET_REQUIRED')
        const target = currentGroup.participants.find((participant) =>
          participant.user.username.toLowerCase() === username.toLowerCase()
        )
        if (!target) throw new Error('GROUP_TARGET_NOT_FOUND')
        if (target.userId === userId) throw new Error('GROUP_CANNOT_TARGET_SELF')

        if (action === 'promoteAdmin' || action === 'demoteAdmin') {
          if (action === 'promoteAdmin' && target.role === 'ADMIN') throw new Error('GROUP_ALREADY_ADMIN')
          if (action === 'demoteAdmin' && target.role !== 'ADMIN') throw new Error('GROUP_NOT_ADMIN')
          await tx.conversationParticipant.updateMany({
            where: { id: target.id, conversationId: currentGroup.id },
            data: { role: action === 'promoteAdmin' ? 'ADMIN' : 'MEMBER' },
          })
          return { action, targetUsername: target.user.username }
        }

        const ownerParticipant = currentGroup.participants.find((participant) => participant.userId === userId)
        if (!ownerParticipant) throw new Error('GROUP_ACCESS_REVOKED')
        await tx.conversationParticipant.update({
          where: { id: ownerParticipant.id },
          data: { role: 'ADMIN' },
        })
        await tx.conversation.update({
          where: { id: currentGroup.id },
          data: { createdById: target.userId },
        })
        return { action, targetUsername: target.user.username }
      }

      if (!name || name.length > 60) throw new Error('GROUP_NAME_INVALID')
      await tx.conversation.update({
        where: { id: currentGroup.id },
        data: { groupName: name },
      })
      return { action: 'rename', name }
    }, { isolationLevel: 'Serializable' })

    if (result.action === 'rename') {
      return json({
        success: true,
        message: 'Nama grup berhasil diperbarui.',
        data: { id: routeParams.id, groupName: result.name },
      })
    }
    const message = result.action === 'promoteAdmin'
      ? 'Admin grup berhasil ditambahkan.'
      : result.action === 'demoteAdmin'
        ? 'Hak admin berhasil dicabut.'
        : 'Kepemilikan grup berhasil dipindahkan. Kamu sekarang menjadi admin.'
    return json({ success: true, message })
  } catch (error) {
    const code = error instanceof Error ? error.message : ''
    if (code === 'GROUP_ACCESS_REVOKED') return json({ success: false, message: 'Keanggotaan grup sudah berubah.' }, 403)
    if (code === 'GROUP_OWNER_REQUIRED') return json({ success: false, message: 'Hanya pemilik grup yang dapat mengubah pengaturan ini.' }, 403)
    if (code === 'GROUP_TARGET_REQUIRED') return json({ success: false, message: 'Username anggota wajib diisi.' }, 400)
    if (code === 'GROUP_TARGET_NOT_FOUND') return json({ success: false, message: 'Anggota tidak ditemukan di grup ini.' }, 404)
    if (code === 'GROUP_CANNOT_TARGET_SELF') return json({ success: false, message: 'Pilih anggota lain.' }, 400)
    if (code === 'GROUP_ALREADY_ADMIN') return json({ success: false, message: 'Anggota tersebut sudah menjadi admin.' }, 409)
    if (code === 'GROUP_NOT_ADMIN') return json({ success: false, message: 'Anggota tersebut bukan admin.' }, 409)
    if (code === 'GROUP_NAME_INVALID') return json({ success: false, message: 'Nama grup wajib diisi dan maksimal 60 karakter.' }, 400)
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return json({ success: false, message: 'Pengaturan grup berubah bersamaan. Muat ulang lalu coba lagi.' }, 409)
    }
    console.error('UPDATE_GROUP_ERROR:', error)
    return json({ success: false, message: 'Pengaturan grup gagal diperbarui.' }, 500)
  }
  })
}

export async function POST(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
    const userId = session?.user?.id
    if (!userId) return json({ success: false, message: 'Silakan login terlebih dahulu.' }, 401)
    if (!(await isActiveUser(userId, db))) return json({ success: false, message: 'Akun Anda dibatasi.' }, 403)

    const group = await getGroup(routeParams.id, userId, db)
    if (!group) return json({ success: false, message: 'Grup tidak ditemukan atau akses ditolak.' }, 404)
    if (!isGroupAdmin(group, userId)) return json({ success: false, message: 'Hanya pemilik atau admin grup yang dapat menambahkan anggota.' }, 403)

    const body: unknown = await req.json().catch(() => null)
    const payload = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {}
    const raw = Array.isArray(payload.usernames) ? payload.usernames : []
    const usernames = Array.from(new Set(raw.filter((value): value is string => typeof value === 'string')
      .map((value) => value.trim().replace(/^@/, '').toLowerCase()).filter(Boolean)))
    if (!usernames.length || usernames.length > 20) return json({ success: false, message: 'Masukkan 1 sampai 20 username.' }, 400)

    await db.$transaction(async (tx) => {
      const actorAccount = await tx.user.findUnique({ where: { id: userId }, select: { isBanned: true } })
      if (!actorAccount || actorAccount.isBanned) throw new Error('GROUP_ACCESS_REVOKED')

      const currentGroup = await tx.conversation.findFirst({
        where: {
          id: group.id,
          isGroup: true,
          participants: { some: { userId } },
        },
        include: {
          participants: {
            orderBy: { joinedAt: 'asc' },
            include: {
              user: {
                select: { id: true, username: true, displayName: true, avatar: true },
              },
            },
          },
        },
      })

      if (!currentGroup) throw new Error('GROUP_ACCESS_REVOKED')
      const ownerId = currentGroup.createdById || currentGroup.participants[0]?.userId
      const actor = currentGroup.participants.find((participant) => participant.userId === userId)
      if (ownerId !== userId && actor?.role !== 'ADMIN') throw new Error('GROUP_ADMIN_ACCESS_REVOKED')

      const currentIds = new Set(currentGroup.participants.map((participant) => participant.userId))
      const users = await tx.user.findMany({
        where: {
          isBanned: false,
          OR: usernames.map((username) => ({ username: { equals: username, mode: 'insensitive' as const } })),
        },
        select: { id: true, username: true },
      })
      const found = new Set(users.map((user) => user.username.toLowerCase()))
      const missing = usernames.filter((username) => !found.has(username))
      if (missing.length) throw new Error('GROUP_MEMBERS_NOT_FOUND')

      const additions = users.filter((user) => !currentIds.has(user.id))
      if (!additions.length) throw new Error('GROUP_MEMBERS_ALREADY_ADDED')
      if (currentGroup.participants.length + additions.length > 20) throw new Error('GROUP_MEMBER_LIMIT')

      const existingMemberIds = Array.from(currentIds)
      const additionIds = additions.map((user) => user.id)
      const blockedMember = await tx.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: { in: additionIds }, blockedId: { in: existingMemberIds } },
            { blockerId: { in: existingMemberIds }, blockedId: { in: additionIds } },
          ],
        },
        select: { id: true },
      })
      if (blockedMember) throw new Error('GROUP_MEMBER_BLOCKED')

      await tx.conversationParticipant.createMany({
        data: additions.map((user) => ({ conversationId: currentGroup.id, userId: user.id })),
        skipDuplicates: true,
      })
    }, { isolationLevel: 'Serializable' })

    const refreshed = await getGroup(group.id, userId, db)
    if (!refreshed) return json({ success: false, message: 'Grup tidak ditemukan.' }, 404)
    return json({ success: true, message: 'Anggota berhasil ditambahkan.', data: { members: membersOf(refreshed), memberCount: refreshed.participants.length } }, 201)
  } catch (error) {
    const code = error instanceof Error ? error.message : ''
    if (code === 'GROUP_ACCESS_REVOKED' || code === 'GROUP_ADMIN_ACCESS_REVOKED') {
      return json({ success: false, message: 'Hak akses pengelolaan grup sudah berubah.' }, 403)
    }
    if (code === 'GROUP_MEMBERS_NOT_FOUND') return json({ success: false, message: 'Salah satu username tidak ditemukan atau akunnya tidak aktif.' }, 404)
    if (code === 'GROUP_MEMBERS_ALREADY_ADDED') return json({ success: false, message: 'Semua akun tersebut sudah menjadi anggota grup.' }, 409)
    if (code === 'GROUP_MEMBER_LIMIT') return json({ success: false, message: 'Grup maksimal 20 anggota.' }, 400)
    if (code === 'GROUP_MEMBER_BLOCKED') return json({ success: false, message: 'Anggota tidak dapat ditambahkan karena ada hubungan blokir.' }, 403)
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return json({ success: false, message: 'Keanggotaan grup berubah bersamaan. Muat ulang lalu coba lagi.' }, 409)
    }
    console.error('ADD_GROUP_MEMBERS_ERROR:', error)
    return json({ success: false, message: 'Anggota gagal ditambahkan.' }, 500)
  }
  })
}

export async function DELETE(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
    const userId = session?.user?.id
    if (!userId) return json({ success: false, message: 'Silakan login terlebih dahulu.' }, 401)
    if (!(await isActiveUser(userId, db))) return json({ success: false, message: 'Akun Anda dibatasi.' }, 403)

    const body: unknown = await req.json().catch(() => ({}))
    const payload = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {}
    const isLeaving = payload.leave === true
    const targetUsername = typeof payload.username === 'string' ? payload.username.trim().replace(/^@/, '') : ''

    const result = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({ where: { id: userId }, select: { isBanned: true } })
      if (!actor || actor.isBanned) throw new Error('GROUP_ACCESS_REVOKED')

      const currentGroup = await tx.conversation.findFirst({
        where: { id: routeParams.id, isGroup: true, participants: { some: { userId } } },
        include: {
          participants: {
            orderBy: { joinedAt: 'asc' },
            include: { user: { select: { id: true, username: true, displayName: true, avatar: true } } },
          },
        },
      })
      if (!currentGroup) throw new Error('GROUP_ACCESS_REVOKED')

      const ownerId = currentGroup.createdById || currentGroup.participants[0]?.userId
      const actorParticipant = currentGroup.participants.find((participant) => participant.userId === userId)
      if (isLeaving) {
        if (ownerId === userId) throw new Error('GROUP_OWNER_CANNOT_LEAVE')
        await tx.conversationParticipant.deleteMany({ where: { conversationId: currentGroup.id, userId } })
        return { left: true, groupId: currentGroup.id }
      }

      if (ownerId !== userId && actorParticipant?.role !== 'ADMIN') throw new Error('GROUP_ADMIN_REQUIRED')
      if (!targetUsername) throw new Error('GROUP_TARGET_REQUIRED')
      const target = currentGroup.participants.find((participant) =>
        participant.user.username.toLowerCase() === targetUsername.toLowerCase()
      )
      if (!target) throw new Error('GROUP_TARGET_NOT_FOUND')
      if (target.userId === userId) throw new Error('GROUP_CANNOT_REMOVE_SELF')
      if (ownerId !== userId && (target.userId === ownerId || target.role === 'ADMIN')) {
        throw new Error('GROUP_CANNOT_REMOVE_ADMIN')
      }

      await tx.conversationParticipant.deleteMany({
        where: { id: target.id, conversationId: currentGroup.id },
      })
      return { left: false, groupId: currentGroup.id }
    }, { isolationLevel: 'Serializable' })

    if (result.left) return json({ success: true, message: 'Kamu telah keluar dari grup.' })
    const refreshed = await getGroup(result.groupId, userId, db)
    return json({
      success: true,
      message: 'Anggota berhasil dikeluarkan.',
      data: refreshed ? { members: membersOf(refreshed), memberCount: refreshed.participants.length } : undefined,
    })
  } catch (error) {
    const code = error instanceof Error ? error.message : ''
    if (code === 'GROUP_ACCESS_REVOKED') return json({ success: false, message: 'Keanggotaan grup sudah berubah.' }, 403)
    if (code === 'GROUP_OWNER_CANNOT_LEAVE') return json({ success: false, message: 'Pembuat grup harus menunjuk pemilik baru sebelum keluar.' }, 403)
    if (code === 'GROUP_ADMIN_REQUIRED') return json({ success: false, message: 'Hanya pemilik atau admin grup yang dapat mengeluarkan anggota.' }, 403)
    if (code === 'GROUP_TARGET_REQUIRED') return json({ success: false, message: 'Username anggota wajib diisi.' }, 400)
    if (code === 'GROUP_TARGET_NOT_FOUND') return json({ success: false, message: 'Anggota tidak ditemukan di grup ini.' }, 404)
    if (code === 'GROUP_CANNOT_REMOVE_SELF') return json({ success: false, message: 'Gunakan opsi keluar dari grup.' }, 400)
    if (code === 'GROUP_CANNOT_REMOVE_ADMIN') return json({ success: false, message: 'Admin hanya dapat mengeluarkan anggota biasa.' }, 403)
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return json({ success: false, message: 'Keanggotaan grup berubah bersamaan. Muat ulang lalu coba lagi.' }, 409)
    }
    console.error('REMOVE_GROUP_MEMBER_ERROR:', error)
    return json({ success: false, message: 'Anggota gagal dikeluarkan.' }, 500)
  }
  })
}
