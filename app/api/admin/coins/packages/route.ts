import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma, Role } from '@prisma/client'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import type { PrismaClient } from '@prisma/client'

export const dynamic = 'force-dynamic'

async function requireAdmin(db: PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) return null

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = await isActiveUser(session.user.id, db)
  if (!user || user.isBanned || !active) return null

  const roles = new Set<Role>([user.role, ...user.userRoles.map((item) => item.role)])
  if (!roles.has(Role.ADMIN) && !roles.has(Role.FOUNDER)) return null

  return user
}

async function assertAdminInTransaction(tx: Prisma.TransactionClient, userId: string) {
  const actor = await tx.user.findUnique({
    where: { id: userId },
    select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
  })
  const roles = new Set<Role>([
    ...(actor ? [actor.role] : []),
    ...(actor?.userRoles.map((item) => item.role) ?? []),
  ])
  if (!actor || actor.isBanned || (!roles.has(Role.ADMIN) && !roles.has(Role.FOUNDER))) {
    throw new Error('ADMIN_ACCESS_REVOKED')
  }
}

function parsePackage(body: Record<string, unknown>) {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const description =
    typeof body.description === 'string' ? body.description.trim() : ''
  const coins = Number(body.coins)
  const price = Number(body.price)

  if (!name || name.length > 80) {
    return { error: 'Nama paket wajib diisi (maksimal 80 karakter).' } as const
  }
  if (!Number.isSafeInteger(coins) || coins <= 0 || coins > 1000000000) {
    return { error: 'Jumlah koin harus bilangan bulat positif.' } as const
  }
  if (!Number.isSafeInteger(price) || price <= 0 || price > 100000000000) {
    return { error: 'Harga harus berupa nominal Rupiah bilangan bulat positif.' } as const
  }
  if (description.length > 240) {
    return { error: 'Deskripsi maksimal 240 karakter.' } as const
  }

  return { value: { name, description: description || null, coins, price } } as const
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const admin = await requireAdmin(db)
    if (!admin) {
      return NextResponse.json({ success: false, message: 'Tidak memiliki akses.' }, { status: 403 })
    }

    const packages = await db.coinPackage.findMany({
      select: {
        id: true,
        name: true,
        description: true,
        coins: true,
        price: true,
        isActive: true,
        createdAt: true,
        _count: { select: { payments: true } },
      },
      orderBy: [{ isActive: 'desc' }, { price: 'asc' }, { createdAt: 'desc' }],
    })

    return NextResponse.json(
      { success: true, data: packages },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  } catch (error) {
    console.error('ADMIN COIN PACKAGES GET ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memuat paket koin.' }, { status: 500 })
  }
  })
}

export async function POST(request: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const admin = await requireAdmin(db)
    if (!admin) {
      return NextResponse.json({ success: false, message: 'Tidak memiliki akses.' }, { status: 403 })
    }

    let parsedBody: unknown
    try {
      parsedBody = await request.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    const body = parsedBody as Record<string, unknown>

    const parsed = parsePackage(body)
    if ('error' in parsed) {
      return NextResponse.json({ success: false, message: parsed.error }, { status: 400 })
    }

    const created = await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, admin.id)
      const item = await tx.coinPackage.create({ data: parsed.value })
      await tx.auditLog.create({
        data: {
          userId: admin.id,
          action: 'COIN_PACKAGE_CREATED',
          targetId: item.id,
          targetType: 'COIN_PACKAGE',
          details: { name: item.name, coins: item.coins, price: item.price },
        },
      })
      return item
    })

    return NextResponse.json({ success: true, message: 'Paket koin berhasil dibuat.', data: created }, { status: 201 })
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    console.error('ADMIN COIN PACKAGES POST ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal membuat paket koin.' }, { status: 500 })
  }
  })
}

export async function PATCH(request: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const admin = await requireAdmin(db)
    if (!admin) {
      return NextResponse.json({ success: false, message: 'Tidak memiliki akses.' }, { status: 403 })
    }

    let parsedBody: unknown
    try {
      parsedBody = await request.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    const body = parsedBody as Record<string, unknown>

    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (!id) {
      return NextResponse.json({ success: false, message: 'ID paket tidak valid.' }, { status: 400 })
    }

    const parsed = parsePackage(body)
    if ('error' in parsed) {
      return NextResponse.json({ success: false, message: parsed.error }, { status: 400 })
    }
    if (typeof body.isActive !== 'boolean') {
      return NextResponse.json({ success: false, message: 'Status paket tidak valid.' }, { status: 400 })
    }

    const updated = await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, admin.id)
      const existing = await tx.coinPackage.findUnique({ where: { id } })
      if (!existing) throw new Error('COIN_PACKAGE_NOT_FOUND')

      const priceOrCoinsChanged =
        parsed.value.price !== existing.price || parsed.value.coins !== existing.coins
      if (priceOrCoinsChanged) {
        const pendingPayments = await tx.payment.count({
          where: { packageId: id, status: 'PENDING' },
        })
        if (pendingPayments > 0) throw new Error('COIN_PACKAGE_HAS_PENDING_PAYMENTS')
      }

      const item = await tx.coinPackage.update({
        where: { id },
        data: { ...parsed.value, isActive: body.isActive as boolean },
      })
      await tx.auditLog.create({
        data: {
          userId: admin.id,
          action: 'COIN_PACKAGE_UPDATED',
          targetId: item.id,
          targetType: 'COIN_PACKAGE',
          details: { name: item.name, coins: item.coins, price: item.price, isActive: item.isActive },
        },
      })
      return item
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    return NextResponse.json({ success: true, message: 'Paket koin berhasil diperbarui.', data: updated })
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    if (error instanceof Error && error.message === 'COIN_PACKAGE_NOT_FOUND') return NextResponse.json({ success: false, message: 'Paket tidak ditemukan.' }, { status: 404 })
    if (error instanceof Error && error.message === 'COIN_PACKAGE_HAS_PENDING_PAYMENTS') return NextResponse.json({ success: false, message: 'Harga atau jumlah koin tidak bisa diubah selama masih ada pembayaran yang menunggu.' }, { status: 409 })
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') return NextResponse.json({ success: false, message: 'Paket atau pembayaran sedang berubah. Muat ulang lalu coba lagi.' }, { status: 409 })
    console.error('ADMIN COIN PACKAGES PATCH ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memperbarui paket koin.' }, { status: 500 })
  }
  })
}
