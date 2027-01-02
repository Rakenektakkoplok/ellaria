
import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { WalletService } from '@/lib/coins/wallet.service'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return withRuntimePrisma(async (db) => {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) {
    return NextResponse.json({ success: false, message: 'Silakan masuk terlebih dahulu.' }, { status: 401 })
  }

  if (!(await isActiveUser(session.user.id, db))) {
    return NextResponse.json({ success: false, message: 'Akun tidak dapat menggunakan fitur ini.' }, { status: 403 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ success: false, message: 'Data permintaan tidak valid.' }, { status: 400 })
  }

  const codeValue = (body as Record<string, unknown>).code
  const code = typeof codeValue === 'string' ? codeValue.trim().toUpperCase() : ''
  if (!/^[A-Z0-9_-]{4,32}$/.test(code)) {
    return NextResponse.json({ success: false, message: 'Masukkan kode redeem yang valid.' }, { status: 400 })
  }

  try {
    const result = await db.$transaction(async (tx) => {
      const account = await tx.user.findUnique({
        where: { id: session.user.id },
        select: { isBanned: true },
      })
      if (!account || account.isBanned) throw new Error('VOUCHER_ACCESS_REVOKED')

      const voucher = await tx.voucher.findUnique({ where: { code } })
      if (!voucher || !voucher.isActive) throw new Error('VOUCHER_INVALID')
      if (voucher.expiresAt && voucher.expiresAt.getTime() <= Date.now()) {
        throw new Error('VOUCHER_EXPIRED')
      }
      if (voucher.usedCount >= voucher.maxUses) throw new Error('VOUCHER_EXHAUSTED')

      const rawValue = voucher.value
      const coins = rawValue && typeof rawValue === 'object' && !Array.isArray(rawValue)
        ? Number(rawValue.coins)
        : Number.NaN
      if (voucher.type !== 'COINS' || !Number.isSafeInteger(coins) || coins <= 0 || coins > 1000000000) {
        throw new Error('VOUCHER_UNSUPPORTED')
      }

      const claimed = await tx.voucher.updateMany({
        where: {
          id: voucher.id,
          isActive: true,
          usedCount: { lt: voucher.maxUses },
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        data: { usedCount: { increment: 1 } },
      })
      if (claimed.count !== 1) throw new Error('VOUCHER_EXHAUSTED')

      await tx.voucherRedemption.create({
        data: { voucherId: voucher.id, userId: session.user.id },
      })

      const balance = await WalletService.addCoinsInTransaction(
        tx,
        session.user.id,
        coins,
        'BONUS',
        voucher.id,
        `Redeem Code ${voucher.code}`
      )

      return { coins, balance }
    })

    return NextResponse.json({
      success: true,
      message: `Kode berhasil ditukar. ${result.coins.toLocaleString('id-ID')} Ellaria Coin telah ditambahkan.`,
      data: result,
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ success: false, message: 'Kode ini sudah pernah kamu gunakan.' }, { status: 409 })
    }
    const reason = error instanceof Error ? error.message : ''
    if (reason === 'VOUCHER_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat menukarkan kode.' }, { status: 403 })
    }
    const messages: Record<string, string> = {
      VOUCHER_INVALID: 'Kode tidak ditemukan atau sedang dinonaktifkan.',
      VOUCHER_EXPIRED: 'Masa berlaku kode sudah berakhir.',
      VOUCHER_EXHAUSTED: 'Kuota penggunaan kode sudah habis.',
      VOUCHER_UNSUPPORTED: 'Jenis hadiah kode ini belum didukung.',
    }
    if (messages[reason]) {
      return NextResponse.json({ success: false, message: messages[reason] }, { status: reason === 'VOUCHER_INVALID' ? 404 : 409 })
    }
    console.error('VOUCHER REDEEM ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal menukarkan kode. Coba lagi.' }, { status: 500 })
  }
  })
}
