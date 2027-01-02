
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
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

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}

const updateSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username minimal 3 karakter')
    .max(30, 'Username maksimal 30 karakter')
    .regex(
      /^[a-zA-Z0-9](?:[a-zA-Z0-9._]*[a-zA-Z0-9])$/,
      'Username hanya boleh berisi huruf, angka, titik, dan underscore; tidak boleh diawali atau diakhiri simbol'
    )
    .transform((value) => value.toLowerCase())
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
  profileNameColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  profileNameFont: z.enum(['default', 'serif', 'rounded', 'mono']).optional(),
  profileRoleIcon: z.enum(['default', 'crown', 'shield', 'sparkles', 'book']).optional(),
  profileVerifiedBadgeColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
})

export async function PATCH(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session =
      await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        {
          success: false,
          message: 'Unauthorized',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak aktif dan tidak dapat mengubah profil.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return privateJson(
        { success: false, message: 'Format permintaan tidak valid.' },
        { status: 400, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const data = updateSchema.parse(body)

    if (data.show18Plus === true) {
      return privateJson(
        { success: false, message: 'Pengaturan konten berlabel 18+ belum tersedia.' },
        { status: 403 }
      )
    }

    if (data.username) {
      const existing =
        await db.user.findFirst({
          where: {
            username: { equals: data.username, mode: 'insensitive' },
            NOT: {
              id: session.user.id,
            },
          },
        })

      if (existing) {
        return privateJson(
          {
            success: false,
            message: 'Username sudah digunakan',
          },
          { status: 409 }
        )
      }
    }

    const user =
      await db.user.update({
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
          profileNameColor: true,
          profileNameFont: true,
          profileRoleIcon: true,
          profileVerifiedBadgeColor: true,

          exp: true,
          level: true,
          followersCount: true,
          followingCount: true,
        },
      })

    return privateJson({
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
      return privateJson(
        { success: false, message: 'Username sudah digunakan.' },
        { status: 409, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    if (error instanceof z.ZodError) {
      return privateJson(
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

    return privateJson(
      {
        success: false,
        message: 'Gagal memperbarui profile',
      },
      { status: 500 }
    )
  }
  })
}
