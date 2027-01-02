import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import type { PrismaClient } from '@prisma/client'
import { Role, SeriesType, Prisma } from '@prisma/client'

async function requireAdmin(db: PrismaClient): Promise<boolean> {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) return false

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = await isActiveUser(session.user.id, db)
  if (!user || user.isBanned || !active) return false

  const roles = new Set<Role>([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])

  return (
    roles.has(Role.ADMIN) ||
    roles.has(Role.FOUNDER)
  )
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

function isValidSeriesType(v: string): v is SeriesType {
  return Object.values(SeriesType).includes(v as SeriesType)
}

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    if (!(await requireAdmin(db))) return NextResponse.json({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })

    const { searchParams } = new URL(req.url)
    const search = searchParams.get('search')?.trim() || ''
    const type = searchParams.get('type') || ''
    const requestedPage = Number(searchParams.get('page') || '1')
    const requestedLimit = Number(searchParams.get('limit') || '20')
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? Math.min(requestedPage, 1000000)
      : 1
    const limit = Number.isSafeInteger(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 1), 100)
      : 20

    const where: Prisma.SeriesWhereInput = {}

    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { slug: { contains: search, mode: 'insensitive' } },
      ]
    }

    if (type) {
      if (!isValidSeriesType(type)) {
        return NextResponse.json({ success: false, message: 'Type series tidak valid' }, { status: 400 })
      }
      where.type = type as SeriesType
    }

    const [series, total] = await db.$transaction([
      db.series.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { _count: { select: { chapters: true, bookmarks: true } } },
      }),
      db.series.count({ where }),
    ])

    return NextResponse.json({
      success: true,
      data: series,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    })
  } catch (error) {
    console.error('ADMIN SERIES GET ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal mengambil data series' }, { status: 500 })
  }
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    if (!(await requireAdmin(db))) return NextResponse.json({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })

    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, message: 'Data series tidak valid.' }, { status: 400 })
    }
    const input = body as Record<string, unknown>
    const title = typeof input.title === 'string' ? input.title.trim() : ''
    const slug = typeof input.slug === 'string' ? input.slug.trim() : ''
    const typeStr = typeof input.type === 'string' ? input.type : 'MANGA'
    const description = typeof input.description === 'string' ? input.description : null
    const cover = typeof input.cover === 'string' ? input.cover : null
    const releaseAtInput = input.releaseAt
    const releaseAt = releaseAtInput === null || releaseAtInput === '' || releaseAtInput === undefined
      ? null
      : typeof releaseAtInput === 'string' ? new Date(releaseAtInput) : new Date('invalid')

    if (!title || title.length > 160 || !slug || slug.length > 180 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      return NextResponse.json({ success: false, message: 'Title atau slug series tidak valid.' }, { status: 400 })
    }
    if (description && description.length > 20000) return NextResponse.json({ success: false, message: 'Deskripsi terlalu panjang.' }, { status: 400 })
    if (cover && cover.length > 2000) return NextResponse.json({ success: false, message: 'URL cover tidak valid.' }, { status: 400 })
    if (!isValidSeriesType(typeStr)) return NextResponse.json({ success: false, message: 'Tipe series tidak valid' }, { status: 400 })
    if (releaseAt && !Number.isFinite(releaseAt.getTime())) return NextResponse.json({ success: false, message: 'Jadwal rilis tidak valid.' }, { status: 400 })

    const existing = await db.series.findUnique({ where: { slug } })
    if (existing) return NextResponse.json({ success: false, message: 'Slug series sudah digunakan' }, { status: 409 })

    const series = await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, session.user.id)
      const created = await tx.series.create({ data: { title, slug, type: typeStr as SeriesType, description, cover, releaseAt } })
      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          action: 'SERIES_CREATED',
          targetId: created.id,
          targetType: 'SERIES',
          details: { title: created.title, slug: created.slug, type: created.type, releaseAt: created.releaseAt?.toISOString() ?? null },
        },
      })
      return created
    })
    return NextResponse.json({ success: true, message: 'Series berhasil dibuat', data: series }, { status: 201 })
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ success: false, message: 'Slug series sudah digunakan.' }, { status: 409 })
    }
    console.error('ADMIN SERIES POST ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal membuat series' }, { status: 500 })
  }
  })
}
