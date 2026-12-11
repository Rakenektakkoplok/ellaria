import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import type { Session } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { Role, Prisma } from '@prisma/client'

type AdminCheckResult = {
  authorized: boolean
  isFounder: boolean
  session: Session | null
}

const privilegedRoles: Role[] = [Role.ADMIN, Role.MODERATOR, Role.FOUNDER]

async function checkAdmin(): Promise<AdminCheckResult> {
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    return { authorized: false, isFounder: false, session: null }
  }

  const user = await prisma.user.findUnique({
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

  return {
    authorized: Boolean(
      user &&
      !user.isBanned &&
      (isFounder || roles.has(Role.ADMIN))
    ),
    isFounder,
    session,
  }
}

// GET — daftar user
export async function GET(req: Request) {
  try {
    const auth = await checkAdmin()

    if (!auth.authorized) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses' },
        { status: 403 }
      )
    }

    const { searchParams } = new URL(req.url)
    const search = searchParams.get('search')?.trim() || ''
    const role = searchParams.get('role') || ''
    const page = Math.max(Number.parseInt(searchParams.get('page') || '1', 10), 1)
    const limit = Math.min(
      Math.max(Number.parseInt(searchParams.get('limit') || '20', 10), 1),
      100
    )

    const where: Prisma.UserWhereInput = {}

    if (search) {
      where.OR = [
        { username: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ]
    }

    if (role && Object.values(Role).includes(role as Role)) {
      where.AND = [
        {
          OR: [
            { role: role as Role },
            { userRoles: { some: { role: role as Role } } },
          ],
        },
      ]
    }

    const [users, total] = await prisma.$transaction([
      prisma.user.findMany({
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
            select: {
              bookmarks: true,
              comments: true,
              followers: true,
              follows: true,
            },
          },
        },
      }),
      prisma.user.count({ where }),
    ])

    const normalizedUsers = users.map((user) => ({
      ...user,
      roles: Array.from(
        new Set([user.role, ...user.userRoles.map((item) => item.role)])
      ),
      followersCount: user._count.followers,
      followingCount: user._count.follows,
    }))

    return NextResponse.json({
      success: true,
      users: normalizedUsers,
      data: normalizedUsers,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    })
  } catch (error) {
    console.error('ADMIN USERS GET ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal mengambil data user' },
      { status: 500 }
    )
  }
}

// PATCH — ubah role / status ban / coin
export async function PATCH(req: Request) {
  try {
    const auth = await checkAdmin()

    if (!auth.authorized || !auth.session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses' },
        { status: 403 }
      )
    }

    const body = await req.json()
    const userId = String(body.userId || '')
    const requestedRole = body.role
    const isBanned =
      typeof body.isBanned === 'boolean' ? body.isBanned : undefined
    const action = String(body.action || '').toUpperCase()

    if (!userId) {
      return NextResponse.json(
        { success: false, message: 'userId wajib diisi' },
        { status: 400 }
      )
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        role: true,
        isBanned: true,
        userRoles: { select: { role: true } },
      },
    })

    if (!targetUser) {
      return NextResponse.json(
        { success: false, message: 'User tidak ditemukan' },
        { status: 404 }
      )
    }

    const targetRoles = new Set<Role>([
      targetUser.role,
      ...targetUser.userRoles.map((item) => item.role),
    ])
    const targetIsFounder = targetRoles.has(Role.FOUNDER)

    if (targetIsFounder && !auth.isFounder) {
      return NextResponse.json(
        { success: false, message: 'Akun Founder hanya dapat dikelola Founder' },
        { status: 403 }
      )
    }

    const updateData: Prisma.UserUpdateInput = {}
    let roleToSet: Role | null = null
    let banValue = isBanned

    if (requestedRole && Object.values(Role).includes(requestedRole as Role)) {
      roleToSet = requestedRole as Role

      if (privilegedRoles.includes(roleToSet) && !auth.isFounder) {
        return NextResponse.json(
          { success: false, message: 'Hanya Founder yang dapat mengatur role Admin, Moderator, atau Founder' },
          { status: 403 }
        )
      }

      if (targetIsFounder && roleToSet !== Role.FOUNDER) {
        return NextResponse.json(
          { success: false, message: 'Role Founder tidak dapat dicabut melalui perubahan role biasa' },
          { status: 403 }
        )
      }
    }

    if (action === 'BAN') banValue = true
    if (action === 'UNBAN') banValue = false

    if (action === 'COINS') {
      const amount = Number(body.amount)
      if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 1000000) {
        return NextResponse.json(
          { success: false, message: 'Jumlah coin tidak valid' },
          { status: 400 }
        )
      }
      updateData.coins = { increment: amount }
    }

    if (banValue !== undefined) {
      updateData.isBanned = banValue
    }

    if (roleToSet) {
      const existingRole = targetRoles.has(roleToSet)
      if (!existingRole) {
        await prisma.userRole.create({
          data: { userId, role: roleToSet },
        })
      }

      // Keep the legacy primary role in sync for older parts of the app.
      updateData.role = roleToSet
    }

    if (
      Object.keys(updateData).length === 0 &&
      !roleToSet
    ) {
      return NextResponse.json(
        { success: false, message: 'Tidak ada perubahan' },
        { status: 400 }
      )
    }

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: updateData,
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

    const result = {
      ...updatedUser,
      roles: Array.from(
        new Set([updatedUser.role, ...updatedUser.userRoles.map((item) => item.role)])
      ),
    }

    return NextResponse.json({
      success: true,
      message: 'User berhasil diperbarui',
      data: result,
    })
  } catch (error) {
    console.error('ADMIN USERS PATCH ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal memperbarui user' },
      { status: 500 }
    )
  }
}
