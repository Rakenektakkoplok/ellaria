import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma, Role } from '@prisma/client'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import type { PrismaClient } from '@prisma/client'

export const dynamic = 'force-dynamic'

async function getAdmin(db: PrismaClient) {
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

  const active = user ? await isActiveUser(session.user.id, db) : false
  if (!user || user.isBanned || !active) return null

  const roles = new Set<Role>([user.role, ...user.userRoles.map((item) => item.role)])
  return roles.has(Role.ADMIN) || roles.has(Role.FOUNDER) ? user : null
}

async function assertAdminInTransaction(tx: Prisma.TransactionClient, userId: string) {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
  })
  const roles = new Set<Role>([
    ...(user ? [user.role] : []),
    ...(user?.userRoles.map((item) => item.role) ?? []),
  ])
  if (!user || user.isBanned || (!roles.has(Role.ADMIN) && !roles.has(Role.FOUNDER))) {
    throw new Error('ADMIN_ACCESS_REVOKED')
  }
}

function privateJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store, max-age=0' },
  })
}

function parseGenre(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Format data genre tidak valid.' } as const
  }

  const body = input as Record<string, unknown>
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const rawSlug = typeof body.slug === 'string' ? body.slug.trim() : ''
  const slug = (rawSlug || name)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  if (!name || name.length > 40) {
    return { error: 'Nama genre wajib diisi dan maksimal 40 karakter.' } as const
  }
  if (!slug || slug.length > 50 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return { error: 'Slug genre tidak valid.' } as const
  }

  return { value: { name, slug } } as const
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    if (!(await getAdmin(db))) return privateJson({ success: false, message: 'Tidak memiliki akses.' }, 403)

    const genres = await db.genre.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      include: { _count: { select: { series: true } } },
    })

    return privateJson({ success: true, data: genres })
  } catch (error) {
    console.error('ADMIN GENRES GET ERROR:', error)
    return privateJson({ success: false, message: 'Gagal mengambil genre.' }, 500)
  }
  })
}

export async function POST(request: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const admin = await getAdmin(db)
    if (!admin) return privateJson({ success: false, message: 'Tidak memiliki akses.' }, 403)

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return privateJson({ success: false, message: 'Format permintaan tidak valid.' }, 400)
    }

    const parsed = parseGenre(body)
    if ('error' in parsed) return privateJson({ success: false, message: parsed.error }, 400)

    const genre = await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, admin.id)
      const created = await tx.genre.create({ data: parsed.value })
      await tx.auditLog.create({
        data: {
          userId: admin.id,
          action: 'GENRE_CREATED',
          targetId: created.id,
          targetType: 'GENRE',
          details: { name: created.name, slug: created.slug },
        },
      })
      return created
    })

    return privateJson({ success: true, data: genre, message: 'Genre berhasil dibuat.' }, 201)
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return privateJson({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, 403)
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return privateJson({ success: false, message: 'Nama atau slug genre sudah digunakan.' }, 409)
    }
    console.error('ADMIN GENRES POST ERROR:', error)
    return privateJson({ success: false, message: 'Gagal membuat genre.' }, 500)
  }
  })
}

export async function PATCH(request: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const admin = await getAdmin(db)
    if (!admin) return privateJson({ success: false, message: 'Tidak memiliki akses.' }, 403)

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return privateJson({ success: false, message: 'Format permintaan tidak valid.' }, 400)
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return privateJson({ success: false, message: 'Format data genre tidak valid.' }, 400)
    }

    const payload = body as Record<string, unknown>
    const id = typeof payload.id === 'string' ? payload.id.trim() : ''
    if (!id) return privateJson({ success: false, message: 'ID genre wajib diisi.' }, 400)

    const existing = await db.genre.findUnique({ where: { id } })
    if (!existing) return privateJson({ success: false, message: 'Genre tidak ditemukan.' }, 404)

    const updateData: Prisma.GenreUpdateInput = {}
    if (typeof payload.isActive === 'boolean') updateData.isActive = payload.isActive
    if (payload.name !== undefined || payload.slug !== undefined) {
      const parsed = parseGenre({
        name: payload.name ?? existing.name,
        slug: payload.slug ?? existing.slug,
      })
      if ('error' in parsed) return privateJson({ success: false, message: parsed.error }, 400)
      updateData.name = parsed.value.name
      updateData.slug = parsed.value.slug
    }
    if (!Object.keys(updateData).length) {
      return privateJson({ success: false, message: 'Tidak ada perubahan yang dikirim.' }, 400)
    }

    const updated = await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, admin.id)
      const current = await tx.genre.findUnique({ where: { id } })
      if (!current) throw new Error('GENRE_NOT_FOUND')
      const result = await tx.genre.update({ where: { id }, data: updateData })
      await tx.auditLog.create({
        data: {
          userId: admin.id,
          action: 'GENRE_UPDATED',
          targetId: id,
          targetType: 'GENRE',
          details: {
            previous: { name: current.name, slug: current.slug, isActive: current.isActive },
            current: { name: result.name, slug: result.slug, isActive: result.isActive },
          },
        },
      })
      return result
    })

    return privateJson({ success: true, data: updated, message: 'Genre berhasil diperbarui.' })
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return privateJson({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, 403)
    }
    if (error instanceof Error && error.message === 'GENRE_NOT_FOUND') {
      return privateJson({ success: false, message: 'Genre tidak ditemukan.' }, 404)
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return privateJson({ success: false, message: 'Nama atau slug genre sudah digunakan.' }, 409)
    }
    console.error('ADMIN GENRES PATCH ERROR:', error)
    return privateJson({ success: false, message: 'Gagal memperbarui genre.' }, 500)
  }
  })
}
