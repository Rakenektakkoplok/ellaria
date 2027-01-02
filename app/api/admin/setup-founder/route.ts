import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { timingSafeEqual } from 'crypto'
import { BruteForceProtection } from '@/lib/security/bruteforce'

const founderSchema = z.object({
  secret: z.string().min(1, 'Secret setup wajib diisi'),
  displayName: z.string().trim().min(2, 'Nama utama minimal 2 karakter').max(30, 'Nama utama maksimal 30 karakter').refine((value) => !/[\u0000-\u001F\u007F]/.test(value), 'Nama utama tidak valid'),
  username: z.string().trim().toLowerCase().min(3, 'Username minimal 3 karakter').max(30, 'Username maksimal 30 karakter').regex(/^[a-zA-Z0-9](?:[a-zA-Z0-9._]*[a-zA-Z0-9])$/, 'Username hanya boleh berisi huruf, angka, titik, dan underscore'),
  email: z.string().trim().toLowerCase().email('Email tidak valid'),
  password: z.string().min(8, 'Password minimal 8 karakter').max(72, 'Password maksimal 72 karakter'),
})

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const forwardedFor = req.headers.get('x-forwarded-for')
    const clientIp = (req.headers.get('x-real-ip') || forwardedFor?.split(',')[0] || 'unknown').trim()
    const attemptIdentifier = `founder-setup:${clientIp}`

    if (!(await BruteForceProtection.consumeAttempt(attemptIdentifier, clientIp, db))) {
      return NextResponse.json({ success: false, message: 'Terlalu banyak percobaan setup. Coba lagi dalam 15 menit.' }, { status: 429 })
    }

    const setupSecret = process.env.FOUNDER_SETUP_SECRET
    if (!setupSecret) {
      return NextResponse.json({ success: false, message: 'FOUNDER_SETUP_SECRET belum dikonfigurasi di Vercel.' }, { status: 500 })
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    const parsed = founderSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ success: false, message: parsed.error.issues[0]?.message || 'Data pendaftaran tidak valid.' }, { status: 400 })
    }

    const data = parsed.data
    const providedSecret = Buffer.from(data.secret, 'utf8')
    const expectedSecret = Buffer.from(setupSecret, 'utf8')
    const validSecret = providedSecret.length === expectedSecret.length &&
      timingSafeEqual(providedSecret, expectedSecret)
    if (!validSecret) {
      return NextResponse.json({ success: false, message: 'Secret setup tidak valid.' }, { status: 401 })
    }

    const result = await db.$transaction(async (tx) => {
      const existingFounder = await tx.user.findFirst({
        where: {
          OR: [
            { role: 'FOUNDER' },
            { userRoles: { some: { role: 'FOUNDER' } } },
          ],
        },
        select: { id: true },
      })
      if (existingFounder) return { conflict: 'FOUNDER_EXISTS' as const }

      const existingUser = await tx.user.findFirst({
        where: { OR: [{ email: data.email }, { username: { equals: data.username, mode: 'insensitive' } }] },
        select: { id: true },
      })
      if (existingUser) return { conflict: 'USER_EXISTS' as const }

      const passwordHash = await bcrypt.hash(data.password, 12)
      const user = await tx.user.create({
        data: {
          displayName: data.displayName,
          username: data.username,
          email: data.email,
          passwordHash,
          role: 'FOUNDER',
          coins: 0,
          exp: 0,
          level: 1,
          userRoles: {
            create: { role: 'FOUNDER' },
          },
        },
        select: { id: true, displayName: true, username: true, email: true, role: true },
      })

      await tx.coinWallet.create({ data: { userId: user.id, balance: 0 } })
      return { user }
    }, { isolationLevel: 'Serializable' })

    if ('conflict' in result && result.conflict === 'FOUNDER_EXISTS') {
      return NextResponse.json({ success: false, message: 'Akun Founder sudah dibuat. Pendaftaran Founder hanya bisa dilakukan satu kali.' }, { status: 409 })
    }
    if ('conflict' in result && result.conflict === 'USER_EXISTS') {
      return NextResponse.json({ success: false, message: 'Email atau username sudah digunakan.' }, { status: 409 })
    }

    await BruteForceProtection.recordAttempt(attemptIdentifier, true, db)
    return NextResponse.json({ success: true, message: 'Akun Founder Ellaria berhasil dibuat.', user: result.user }, { status: 201 })
  } catch (error) {
    console.error('SETUP_FOUNDER_ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal membuat akun Founder. Periksa konfigurasi dan coba lagi.' }, { status: 500 })
  }
  })
}
