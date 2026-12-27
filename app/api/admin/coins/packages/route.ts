import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Role } from '@prisma/client'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

async function requireAdmin() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return null

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = await isActiveUser(session.user.id)
  if (!user || user.isBanned || !active) return null

  const roles = new Set<Role>([user.role, ...user.userRoles.map((item) => item.role)])
  if (!roles.has(Role.ADMIN) && !roles.has(Role.FOUNDER)) return null

  return user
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
  try {
    const admin = await requireAdmin()
    if (!admin) {
      return NextResponse.json({ success: false, message: 'Tidak memiliki akses.' }, { status: 403 })
    }

    const packages = await prisma.coinPackage.findMany({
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
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin()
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

    const created = await prisma.$transaction(async (tx) => {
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
    console.error('ADMIN COIN PACKAGES POST ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal membuat paket koin.' }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await requireAdmin()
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

    const existing = await prisma.coinPackage.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Paket tidak ditemukan.' }, { status: 404 })
    }

    const parsed = parsePackage(body)
    if ('error' in parsed) {
      return NextResponse.json({ success: false, message: parsed.error }, { status: 400 })
    }

    if (typeof body.isActive !== 'boolean') {
      return NextResponse.json({ success: false, message: 'Status paket tidak valid.' }, { status: 400 })
    }

    const priceOrCoinsChanged =
      parsed.value.price !== existing.price || parsed.value.coins !== existing.coins

    if (priceOrCoinsChanged) {
      const pendingPayments = await prisma.payment.count({
        where: { packageId: id, status: 'PENDING' },
      })
      if (pendingPayments > 0) {
        return NextResponse.json({
          success: false,
          message: 'Harga atau jumlah koin tidak bisa diubah selama masih ada pembayaran yang menunggu. Nonaktifkan paket atau tunggu pembayaran selesai.',
        }, { status: 409 })
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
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
          details: {
            name: item.name,
            coins: item.coins,
            price: item.price,
            isActive: item.isActive,
          },
        },
      })
      return item
    })

    return NextResponse.json({ success: true, message: 'Paket koin berhasil diperbarui.', data: updated })
  } catch (error) {
    console.error('ADMIN COIN PACKAGES PATCH ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memperbarui paket koin.' }, { status: 500 })
  }
}
