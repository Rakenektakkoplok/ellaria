import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import bcrypt from 'bcryptjs'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { BruteForceProtection } from '@/lib/security/bruteforce'
import { isActiveUser } from '@/lib/users/is-active-user'
import type { PrismaClient } from '@prisma/client'

const schema = z.object({
  currentPassword: z.string().min(1, 'Password saat ini wajib diisi'),
  newPassword: z.string()
    .min(8, 'Password baru minimal 8 karakter')
    .max(72, 'Password baru maksimal 72 karakter')
    .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, 'Gunakan huruf besar, huruf kecil, dan angka'),
  confirmPassword: z.string(),
}).refine((value) => value.newPassword === value.confirmPassword, {
  message: 'Konfirmasi password tidak cocok',
  path: ['confirmPassword'],
}).refine((value) => value.currentPassword !== value.newPassword, {
  message: 'Password baru harus berbeda dari password saat ini',
  path: ['newPassword'],
})

export async function POST(request: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    const userId = session?.user?.id
    if (!userId) {
      return NextResponse.json({ success: false, message: 'Silakan login kembali.' }, { status: 401 })
    }

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }

    const parsed = schema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ success: false, message: parsed.error.issues[0]?.message || 'Data tidak valid.' }, { status: 400 })
    }

    const forwardedFor = request.headers.get('x-forwarded-for')
    const clientIp = (request.headers.get('x-real-ip') || forwardedFor?.split(',')[0] || 'unknown').trim()
    const attemptIdentifier = `${userId}:change-password`
    if (!(await BruteForceProtection.consumeAttempt(attemptIdentifier, clientIp, db))) {
      return NextResponse.json({ success: false, message: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' }, { status: 429 })
    }

    const user = await db.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    })
    if (!user || !(await isActiveUser(userId, db))) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat melakukan tindakan ini.' }, { status: 403 })
    }
    if (!user.passwordHash) {
      return NextResponse.json({ success: false, message: 'Akun ini belum menggunakan password. Atur password melalui metode pemulihan akun yang tersedia.' }, { status: 400 })
    }

    const validPassword = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash)
    if (!validPassword) {
      return NextResponse.json({ success: false, message: 'Password saat ini salah.' }, { status: 400 })
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12)
    await db.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        sessionVersion: { increment: 1 },
      },
    })
    await BruteForceProtection.recordAttempt(attemptIdentifier, true, db)

    return NextResponse.json({
      success: true,
      revokeAllSessions: true,
      message: 'Password berhasil diganti. Semua sesi login lama akan diminta login ulang.',
    })
  } catch (error) {
    console.error('CHANGE_PASSWORD_ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal mengganti password.' }, { status: 500 })
  }
  })
}
