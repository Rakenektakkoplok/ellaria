import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import type { Session } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { Role, Prisma } from '@prisma/client'
import { isActiveUser } from '@/lib/users/is-active-user'
import type { PrismaClient } from '@prisma/client'

type AdminCheckResult = {
  authorized: boolean
  isFounder: boolean
  isAdmin: boolean
  session: Session | null
}

const privilegedRoles: Role[] = [Role.ADMIN, Role.MODERATOR, Role.FOUNDER]

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}

async function checkAdmin(db: PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))

  if (!session?.user?.id) {
    return { authorized: false, isFounder: false, isAdmin: false, session: null }
  }

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  const roles = new Set<Role>([
    ...(user?.userRoles.map((item) => item.role) ?? []),
    ...(user ? [user.role] : []),
  ])

  const isFounder = roles.has(Role.FOUNDER)
  const active = user ? await isActiveUser(session.user.id, db) : false

  return {
    authorized: Boolean(
      user &&
      active &&
      !user.isBanned &&
      (isFounder || roles.has(Role.ADMIN))
    ),
    isFounder,
    isAdmin: roles.has(Role.ADMIN),
    session,
  }
}

function normalizeRoles(role: Role, userRoles: { role: Role }[]) {
  return Array.from(new Set([role, ...userRoles.map((item) => item.role)]))
}

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await checkAdmin(db)

    if (!auth.authorized) {
      return privateJson({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })
    }

    const { searchParams } = new URL(req.url)
    const search = searchParams.get('search')?.trim() || ''
    const role = searchParams.get('role') || ''
    const requestedPage = Number(searchParams.get('page') || '1')
    const requestedLimit = Number(searchParams.get('limit') || '20')
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? Math.min(requestedPage, 1000000)
      : 1
    const limit = Number.isSafeInteger(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 1), 100)
      : 20

    const where: Prisma.UserWhereInput = {}

    if (search) {
      where.OR = [
        { username: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ]
    }

    if (role && Object.values(Role).includes(role as Role)) {
      where.AND = [{
        OR: [
          { role: role as Role },
          { userRoles: { some: { role: role as Role } } },
        ],
      }]
    }

    const [users, total] = await db.$transaction([
      db.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          username: true,
          email: true,
          avatar: true,
          role: true,
          userRoles: { select: { role: true } },
          coins: true,
          exp: true,
          level: true,
          isBanned: true,
          show18Plus: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: { bookmarks: true, comments: true, followers: true, follows: true },
          },
        },
      }),
      db.user.count({ where }),
    ])

    const normalizedUsers = users.map((user) => ({
      ...user,
      roles: normalizeRoles(user.role, user.userRoles),
      followersCount: user._count.followers,
      followingCount: user._count.follows,
    }))

    return privateJson({
      success: true,
      users: normalizedUsers,
      data: normalizedUsers,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    })
  } catch (error) {
    console.error('ADMIN USERS GET ERROR:', error)
    return privateJson({ success: false, message: 'Gagal mengambil data user' }, { status: 500 })
  }
  })
}

export async function PATCH(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await checkAdmin(db)

    if (!auth.authorized || !auth.session?.user?.id) {
      return privateJson({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return privateJson({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return privateJson({ success: false, message: 'Data permintaan tidak valid.' }, { status: 400 })
    }
    const payload = body as Record<string, unknown>
    const userId = String(payload.userId || '')
    const action = String(payload.action || '').toUpperCase()
    const requestedRole = payload.role as Role | undefined
    const roleAction = String(payload.roleAction || 'ADD').toUpperCase()
    let banValue = typeof payload.isBanned === 'boolean' ? payload.isBanned : undefined

    if (!userId) {
      return privateJson({ success: false, message: 'userId wajib diisi' }, { status: 400 })
    }

    if (requestedRole && !Object.values(Role).includes(requestedRole)) {
      return privateJson({ success: false, message: 'Role tidak valid' }, { status: 400 })
    }

    if (requestedRole && !auth.isFounder && !auth.isAdmin) {
      return privateJson(
        { success: false, message: 'Hanya Admin atau Founder yang dapat mengubah role pengguna.' },
        { status: 403 }
      )
    }

    const target = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        role: true,
        isBanned: true,
        userRoles: { select: { role: true } },
      },
    })

    if (!target) {
      return privateJson({ success: false, message: 'User tidak ditemukan' }, { status: 404 })
    }

    const targetRoles = new Set<Role>([target.role, ...target.userRoles.map((item) => item.role)])
    const targetIsPrivileged = privilegedRoles.some((role) => targetRoles.has(role))

    if (targetIsPrivileged && !auth.isFounder) {
      return privateJson({ success: false, message: 'Hanya Founder yang dapat mengelola akun dengan role istimewa' }, { status: 403 })
    }

    if (requestedRole && privilegedRoles.includes(requestedRole) && !auth.isFounder) {
      return privateJson({ success: false, message: 'Hanya Founder yang dapat mengatur Admin, Moderator, atau Founder' }, { status: 403 })
    }

    if (action === 'BAN') banValue = true
    if (action === 'UNBAN') banValue = false

    if (banValue === true && targetRoles.has(Role.FOUNDER)) {
      return privateJson({ success: false, message: 'Akun Founder tidak dapat diblokir dari panel ini' }, { status: 403 })
    }

    if (action === 'COINS' && !auth.isFounder && !auth.isAdmin) {
      return privateJson(
        { success: false, message: 'Hanya Admin atau Founder yang dapat mengubah saldo Coin.' },
        { status: 403 }
      )
    }

    const amount = action === 'COINS' ? Number(payload.amount) : 0
    if (action === 'COINS' && (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 1000000)) {
      return privateJson({ success: false, message: 'Jumlah coin tidak valid' }, { status: 400 })
    }

    if (requestedRole && !['ADD', 'REMOVE'].includes(roleAction)) {
      return privateJson({ success: false, message: 'Aksi role tidak valid' }, { status: 400 })
    }

    if (requestedRole === Role.FOUNDER && roleAction === 'REMOVE') {
      return privateJson({ success: false, message: 'Gunakan prosedur khusus untuk memindahkan kepemilikan Founder' }, { status: 403 })
    }

    const updated = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: auth.session!.user.id },
        select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
      })
      const actorRoles = new Set<Role>([
        ...(actor ? [actor.role] : []),
        ...(actor?.userRoles.map((item) => item.role) ?? []),
      ])
      const actorIsFounder = Boolean(actor && !actor.isBanned && actorRoles.has(Role.FOUNDER))
      const actorIsAdmin = Boolean(actor && !actor.isBanned && actorRoles.has(Role.ADMIN))
      if (!actorIsFounder && !actorIsAdmin) throw new Error('ADMIN_ACCESS_REVOKED')

      const currentTarget = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, isBanned: true, userRoles: { select: { role: true } } },
      })
      if (!currentTarget) throw new Error('USER_NOT_FOUND')
      const currentTargetRoles = new Set<Role>([
        currentTarget.role,
        ...currentTarget.userRoles.map((item) => item.role),
      ])
      const currentTargetIsPrivileged = privilegedRoles.some((role) => currentTargetRoles.has(role))
      if (currentTargetIsPrivileged && !actorIsFounder) throw new Error('PRIVILEGED_USER_PROTECTED')
      if (requestedRole && privilegedRoles.includes(requestedRole) && !actorIsFounder) {
        throw new Error('FOUNDER_ROLE_REQUIRED')
      }
      if (banValue === true && currentTargetRoles.has(Role.FOUNDER)) {
        throw new Error('FOUNDER_BAN_PROTECTED')
      }

      if (requestedRole) {
        const alreadyHasRole = currentTargetRoles.has(requestedRole)

        if (roleAction === 'ADD' && !alreadyHasRole) {
          await tx.userRole.create({ data: { userId, role: requestedRole } })
        }

        if (roleAction === 'REMOVE' && alreadyHasRole) {
          if (requestedRole === Role.FOUNDER) {
            throw new Error('FOUNDER_ROLE_PROTECTED')
          }

          await tx.userRole.deleteMany({ where: { userId, role: requestedRole } })

          if (currentTarget.role === requestedRole) {
            const remainingRole = Array.from(currentTargetRoles).find((role) => role !== requestedRole) || Role.USER
            await tx.user.update({ where: { id: userId }, data: { role: remainingRole } })
          }
        }

        if (roleAction === 'ADD' && !alreadyHasRole && currentTarget.role === Role.USER) {
          await tx.user.update({ where: { id: userId }, data: { role: requestedRole } })
        }

        if ((roleAction === 'ADD' && !alreadyHasRole) || (roleAction === 'REMOVE' && alreadyHasRole)) {
          await tx.auditLog.create({
            data: {
              userId: auth.session!.user.id,
              action: roleAction === 'ADD' ? 'ADMIN_ADD_USER_ROLE' : 'ADMIN_REMOVE_USER_ROLE',
              targetId: userId,
              targetType: 'USER',
              details: {
                role: requestedRole,
                roleAction,
                previousRoles: Array.from(currentTargetRoles),
                requestedByRole: actorIsFounder ? 'FOUNDER' : 'ADMIN',
              },
            },
          })
        }
      }

      const updateData: Prisma.UserUpdateInput = {}
      if (banValue !== undefined) updateData.isBanned = banValue
      if (action === 'COINS') {
        await tx.coinWallet.upsert({
          where: { userId },
          create: { userId, balance: 0 },
          update: {},
        })

        if (amount > 0) {
          await tx.coinWallet.update({
            where: { userId },
            data: { balance: { increment: amount } },
          })
        } else {
          const debit = await tx.coinWallet.updateMany({
            where: { userId, balance: { gte: Math.abs(amount) } },
            data: { balance: { decrement: Math.abs(amount) } },
          })
          if (debit.count !== 1) throw new Error('ADMIN_COIN_BALANCE_INSUFFICIENT')
        }

        const wallet = await tx.coinWallet.findUniqueOrThrow({
          where: { userId },
          select: { balance: true },
        })

        await tx.user.update({
          where: { id: userId },
          data: { coins: { increment: amount } },
        })

        await tx.coinTransaction.create({
          data: {
            userId,
            type: 'ADMIN_GRANT',
            amount,
            balance: wallet.balance,
            description: `Penyesuaian saldo oleh pengelola: ${amount > 0 ? '+' : ''}${amount} Coin`,
          },
        })
      }

      if (Object.keys(updateData).length) {
        await tx.user.update({ where: { id: userId }, data: updateData })
        if (banValue !== undefined && banValue !== currentTarget.isBanned) {
          await tx.auditLog.create({
            data: {
              userId: auth.session!.user.id,
              action: banValue ? 'ADMIN_BAN_USER' : 'ADMIN_UNBAN_USER',
              targetId: userId,
              targetType: 'USER',
              details: { previousIsBanned: currentTarget.isBanned, newIsBanned: banValue },
            },
          })
        }
      }

      if (action === 'COINS') {
        await tx.auditLog.create({
          data: {
            userId: auth.session!.user.id,
            action: 'ADMIN_ADJUST_COINS',
            targetId: userId,
            targetType: 'USER',
            details: { amount, description: 'Penyesuaian saldo melalui Manajemen User' },
          },
        })
      }

      return tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          id: true,
          username: true,
          email: true,
          avatar: true,
          role: true,
          userRoles: { select: { role: true } },
          coins: true,
          exp: true,
          level: true,
          isBanned: true,
          createdAt: true,
          updatedAt: true,
        },
      })
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    const result = { ...updated, roles: normalizeRoles(updated.role, updated.userRoles) }

    return privateJson({
      success: true,
      message: 'User berhasil diperbarui',
      data: result,
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return privateJson({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'USER_NOT_FOUND') {
      return privateJson({ success: false, message: 'User tidak ditemukan.' }, { status: 404 })
    }
    if (error instanceof Error && error.message === 'PRIVILEGED_USER_PROTECTED') {
      return privateJson({ success: false, message: 'Hanya Founder yang dapat mengelola akun dengan role istimewa.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'FOUNDER_ROLE_REQUIRED') {
      return privateJson({ success: false, message: 'Hanya Founder yang dapat mengatur Admin, Moderator, atau Founder.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'FOUNDER_BAN_PROTECTED') {
      return privateJson({ success: false, message: 'Akun Founder tidak dapat diblokir dari panel ini.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'ADMIN_COIN_BALANCE_INSUFFICIENT') {
      return privateJson({ success: false, message: 'Saldo Coin tidak mencukupi untuk pengurangan ini.' }, { status: 409 })
    }
    if (error instanceof Error && error.message === 'FOUNDER_ROLE_PROTECTED') {
      return privateJson({ success: false, message: 'Role Founder tidak dapat dicabut langsung' }, { status: 403 })
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return privateJson({ success: false, message: 'Data akun berubah bersamaan. Muat ulang lalu coba lagi.' }, { status: 409 })
    }
    console.error('ADMIN USERS PATCH ERROR:', error)
    return privateJson({ success: false, message: 'Gagal memperbarui user' }, { status: 500 })
  }
  })
}
