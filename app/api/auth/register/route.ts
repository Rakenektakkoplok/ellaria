import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import bcrypt from 'bcryptjs'
import { z } from 'zod'

const registerSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Nama utama minimal 2 karakter')
    .max(30, 'Nama utama maksimal 30 karakter')
    .refine((value) => !/[\u0000-\u001F\u007F]/.test(value), {
      message: 'Nama utama mengandung karakter yang tidak valid',
    }),

  username: z
    .string()
    .trim()
    .min(3, 'Username minimal 3 karakter')
    .max(30, 'Username maksimal 30 karakter')
    .regex(
      /^[a-zA-Z0-9](?:[a-zA-Z0-9._]*[a-zA-Z0-9])$/,
      'Username hanya boleh berisi huruf, angka, titik, dan underscore; tidak boleh diawali atau diakhiri simbol'
    ),

  email: z.string().trim().email('Email tidak valid'),
  password: z.string().min(8, 'Password minimal 8 karakter'),
})

export async function POST(req: Request) {
  try {
    const body = await req.json()

    const parsed = registerSchema.safeParse({
      displayName: String(body.displayName ?? ''),
      username: String(body.username ?? '').toLowerCase(),
      email: String(body.email ?? '').toLowerCase(),
      password: String(body.password ?? ''),
    })

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: parsed.error.issues[0]?.message || 'Data pendaftaran tidak valid',
          errors: parsed.error.flatten(),
        },
        { status: 400 }
      )
    }

    const data = parsed.data

    const existingEmail = await prisma.user.findUnique({
      where: { email: data.email },
      select: { id: true },
    })

    if (existingEmail) {
      return NextResponse.json(
        { success: false, message: 'Email sudah digunakan' },
        { status: 409 }
      )
    }

    const existingUsername = await prisma.user.findFirst({
      where: {
        username: {
          equals: data.username,
          mode: 'insensitive',
        },
      },
      select: { id: true },
    })

    if (existingUsername) {
      return NextResponse.json(
        { success: false, message: 'Username sudah digunakan. Coba username lain.' },
        { status: 409 }
      )
    }

    const passwordHash = await bcrypt.hash(data.password, 12)

    const user = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          displayName: data.displayName,
          username: data.username,
          email: data.email,
          passwordHash,
          role: 'USER',
          coins: 0,
          exp: 0,
          level: 1,
        },
      })

      await tx.coinWallet.create({
        data: {
          userId: newUser.id,
          balance: 0,
        },
      })

      return newUser
    })

    return NextResponse.json(
      {
        success: true,
        message: 'Akun berhasil dibuat',
        user: {
          id: user.id,
          displayName: user.displayName,
          username: user.username,
          email: user.email,
        },
      },
      { status: 201 }
    )
  } catch (error) {
    console.error('REGISTER_ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Terjadi kesalahan pada server',
      },
      { status: 500 }
    )
  }
}
