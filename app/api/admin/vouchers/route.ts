
import { NextResponse } from 'next/server'
import { Prisma, Role } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import type { PrismaClient } from '@prisma/client'

export const dynamic = 'force-dynamic'

async function requireAdmin(db: PrismaClient): Promise<boolean> {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) return null

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, isBanned: true, userRoles: { select: { role: true } } },
  })
  const active = await isActiveUser(session.user.id, db)
  if (!user || user.isBanned || !active) return null

  const roles = new Set<Role>([user.role, ...user.userRoles.map((item) => item.role)])
  return roles.has(Role.ADMIN) || roles.has(Role.FOUNDER) ? user : null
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

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const admin = await requireAdmin(db)
    if (!admin) return NextResponse.json({ success: false, message: 'Tidak memiliki akses.' }, { status: 403 })

    const vouchers = await db.voucher.findMany({
      select: {
        id: true, code: true, type: true, value: true, maxUses: true,
        usedCount: true, expiresAt: true, isActive: true, createdAt: true,
        _count: { select: { redemptions: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
    return NextResponse.json(
      { success: true, data: vouchers },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  } catch (error) {
    console.error('ADMIN VOUCHERS GET ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memuat kode redeem.' }, { status: 500 })
  }
  })
}

export async function POST(request: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const admin = await requireAdmin(db)
    if (!admin) return NextResponse.json({ success: false, message: 'Tidak memiliki akses.' }, { status: 403 })

    let parsedBody: unknown
    try { parsedBody = await request.json() } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    const body = parsedBody as Record<string, unknown>

    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : ''
    const coins = Number(body.coins)
    const maxUses = Number(body.maxUses)
    const expiresAtText = typeof body.expiresAt === 'string' ? body.expiresAt.trim() : ''
    const expiresAt = expiresAtText ? new Date(expiresAtText) : null

    if (!/^[A-Z0-9_-]{4,32}$/.test(code)) {
      return NextResponse.json({ success: false, message: 'Kode harus 4–32 karakter: huruf, angka, garis bawah, atau tanda hubung.' }, { status: 400 })
    }
    if (!Number.isSafeInteger(coins) || coins <= 0 || coins > 1000000000) {
      return NextResponse.json({ success: false, message: 'Hadiah koin harus bilangan bulat positif.' }, { status: 400 })
    }
    if (!Number.isSafeInteger(maxUses) || maxUses <= 0 || maxUses > 1000000) {
      return NextResponse.json({ success: false, message: 'Batas penggunaan harus bilangan bulat positif.' }, { status: 400 })
    }
    if (expiresAtText && (!expiresAt || Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now())) {
      return NextResponse.json({ success: false, message: 'Tanggal kedaluwarsa harus berada di masa depan.' }, { status: 400 })
    }

    const created = await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, admin.id)
      const voucher = await tx.voucher.create({
        data: { code, type: 'COINS', value: { coins }, maxUses, expiresAt },
      })
      await tx.auditLog.create({
        data: {
          userId: admin.id,
          action: 'VOUCHER_CREATED',
          targetId: voucher.id,
          targetType: 'VOUCHER',
          details: { code, coins, maxUses, expiresAt: expiresAt?.toISOString() ?? null },
        },
      })
      return voucher
    })

    return NextResponse.json({ success: true, message: 'Kode redeem berhasil dibuat.', data: created }, { status: 201 })
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      return NextResponse.json({ success: false, message: 'Kode tersebut sudah digunakan. Pilih kode lain.' }, { status: 409 })
    }
    console.error('ADMIN VOUCHERS POST ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal membuat kode redeem.' }, { status: 500 })
  }
  })
}

export async function PATCH(request: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const admin = await requireAdmin(db)
    if (!admin) return NextResponse.json({ success: false, message: 'Tidak memiliki akses.' }, { status: 403 })

    let parsedBody: unknown
    try { parsedBody = await request.json() } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    const body = parsedBody as Record<string, unknown>
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (!id || typeof body.isActive !== 'boolean') {
      return NextResponse.json({ success: false, message: 'Data perubahan tidak valid.' }, { status: 400 })
    }

    const updated = await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, admin.id)
      const voucher = await tx.voucher.update({
        where: { id },
        data: { isActive: body.isActive as boolean },
      })
      await tx.auditLog.create({
        data: {
          userId: admin.id,
          action: body.isActive ? 'VOUCHER_ENABLED' : 'VOUCHER_DISABLED',
          targetId: voucher.id,
          targetType: 'VOUCHER',
          details: { code: voucher.code, isActive: voucher.isActive },
        },
      })
      return voucher
    })
    return NextResponse.json({ success: true, message: 'Status kode redeem diperbarui.', data: updated })
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2025') {
      return NextResponse.json({ success: false, message: 'Kode redeem tidak ditemukan.' }, { status: 404 })
    }
    console.error('ADMIN VOUCHERS PATCH ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memperbarui kode redeem.' }, { status: 500 })
  }
  })
}
