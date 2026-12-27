
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'
import { z } from 'zod'

const avatarSchema = z
  .string()
  .max(2048)
  .refine((value) => {
    // Izinkan alamat penyimpanan internal Ellaria.
    if (
      value.startsWith('/uploads/') ||
      value.startsWith('/api/storage/')
    ) {
      return (
        !value.includes('..') &&
        !value.includes('\\')
      )
    }

    // Tetap izinkan URL HTTPS untuk kompatibilitas data lama.
    try {
      const parsed = new URL(value)

      return (
        parsed.protocol === 'https:' ||
        parsed.protocol === 'http:'
      )
    } catch {
      return false
    }
  }, 'Alamat foto profil tidak valid.')

const updateSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(30)
    .optional(),

  avatar: avatarSchema
    .nullable()
    .optional(),

  coverImage: avatarSchema
    .nullable()
    .optional(),

  bio: z
    .string()
    .max(500)
    .nullable()
    .optional(),

  show18Plus: z
    .boolean()
    .optional(),

  storyArchiveEnabled: z
    .boolean()
    .optional(),
})

export async function PATCH(req: Request) {
  try {
    const session =
      await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Unauthorized',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak aktif dan tidak dapat mengubah profil.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format permintaan tidak valid.' },
        { status: 400, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const data = updateSchema.parse(body)

    if (data.show18Plus === true) {
      return NextResponse.json(
        { success: false, message: 'Pengaturan konten berlabel 18+ belum tersedia.' },
        { status: 403 }
      )
    }

    if (data.username) {
      const existing =
        await prisma.user.findFirst({
          where: {
            username: data.username,
            NOT: {
              id: session.user.id,
            },
          },
        })

      if (existing) {
        return NextResponse.json(
          {
            success: false,
            message: 'Username sudah digunakan',
          },
          { status: 409 }
        )
      }
    }

    const user =
      await prisma.user.update({
        where: {
          id: session.user.id,
        },
        data,
        select: {
          id: true,
          username: true,
          email: true,
          avatar: true,
          coverImage: true,
          bio: true,
          role: true,

          userRoles: {
            select: {
              role: true,
            },
          },

          show18Plus: true,
          storyArchiveEnabled: true,

          exp: true,
          level: true,
          followersCount: true,
          followingCount: true,
        },
      })

    return NextResponse.json({
      success: true,
      message: 'Profile berhasil diperbarui',
      data: {
        ...user,
        roles: Array.from(
          new Set([
            user.role,
            ...user.userRoles.map(
              (item) => item.role
            ),
          ])
        ),
      },
    })
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'P2002'
    ) {
      return NextResponse.json(
        { success: false, message: 'Username sudah digunakan.' },
        { status: 409, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          message: 'Data profile tidak valid',
          errors: error.issues,
        },
        { status: 400 }
      )
    }

    console.error(
      'PATCH /api/users/update:',
      error
    )

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal memperbarui profile',
      },
      { status: 500 }
    )
  }
}
