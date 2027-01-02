import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { Role, Prisma } from '@prisma/client'
import type { PrismaClient } from '@prisma/client'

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

  return roles.has(Role.ADMIN) || roles.has(Role.FOUNDER)
}

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    if (!(await requireAdmin(db))) {
      return NextResponse.json({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })
    }

    const { searchParams } = new URL(req.url)
    const seriesId = searchParams.get('seriesId') || ''
    const search = searchParams.get('search')?.trim() || ''
    const requestedPage = Number(searchParams.get('page') || 1)
    const requestedLimit = Number(searchParams.get('limit') || 50)
    const page = Number.isSafeInteger(requestedPage) ? Math.min(1000000, Math.max(1, requestedPage)) : 1
    const limit = Number.isSafeInteger(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50
    const where: Prisma.ChapterWhereInput = {}

    if (seriesId) where.seriesId = seriesId
    if (search) where.OR = [{ title: { contains: search, mode: 'insensitive' } }]

    const [chapters, total] = await db.$transaction([
      db.chapter.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ seriesId: 'asc' }, { chapterNumber: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        include: { series: { select: { id: true, title: true, slug: true } } },
      }),
      db.chapter.count({ where }),
    ])

    return NextResponse.json({
      success: true,
      data: chapters,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('ADMIN CHAPTERS GET ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal mengambil chapter' }, { status: 500 })
  }
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    if (!(await requireAdmin(db))) {
      return NextResponse.json({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })
    }

    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    let parsedBody: unknown
    try {
      parsedBody = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    const body = parsedBody as Record<string, unknown>
    const seriesId = typeof body.seriesId === 'string' ? body.seriesId.trim() : ''
    const rawNumber = body.chapterNumber ?? body.number
    const chapterNumber = Number(rawNumber)
    const suppliedTitle = typeof body.title === 'string' ? body.title.trim() : ''
    const title = suppliedTitle || (chapterNumber === 0 ? 'Prolog' : `Chapter ${chapterNumber}`)
    const rawCoinPrice = Number(body.coinPrice ?? 0)
    const coinPrice = rawCoinPrice

    if (
      !seriesId ||
      rawNumber === undefined ||
      rawNumber === null ||
      String(rawNumber).trim() === '' ||
      !Number.isFinite(chapterNumber) ||
      chapterNumber < 0 ||
      chapterNumber > 1000000000
    ) {
      return NextResponse.json(
        { success: false, message: 'Series dan nomor chapter (minimal 0) wajib diisi dengan benar' },
        { status: 400 },
      )
    }

    const series = await db.series.findUnique({
      where: { id: seriesId },
      include: {
        owner: { select: { role: true, userRoles: { select: { role: true } } } },
        creator: { select: { user: { select: { role: true, userRoles: { select: { role: true } } } } } },
      },
    })
    if (!series) {
      return NextResponse.json({ success: false, message: 'Series tidak ditemukan' }, { status: 404 })
    }

    const actor = await db.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
    })
    const actorRoles = new Set<Role>([
      ...(actor ? [actor.role] : []),
      ...(actor?.userRoles.map((item) => item.role) ?? []),
    ])
    if (!actor || actor.isBanned || (!actorRoles.has(Role.ADMIN) && !actorRoles.has(Role.FOUNDER))) {
      return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    const ownerRoles = new Set<Role>([
      ...(series.owner ? [series.owner.role] : []),
      ...(series.owner?.userRoles.map((item) => item.role) ?? []),
      ...(series.creator?.user ? [series.creator.user.role] : []),
      ...(series.creator?.user?.userRoles.map((item) => item.role) ?? []),
    ])
    if (ownerRoles.has(Role.FOUNDER) && !actorRoles.has(Role.FOUNDER)) {
      return NextResponse.json({ success: false, message: 'Karya milik Founder hanya dapat dikelola Founder.' }, { status: 403 })
    }

    if (!Number.isSafeInteger(coinPrice) || coinPrice < 0 || coinPrice > 2147483647) {
      return NextResponse.json({ success: false, message: 'Harga Coin tidak valid.' }, { status: 400 })
    }

    const chapter = await db.$transaction(async (tx) => {
      const currentActor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
      })
      const currentRoles = new Set<Role>([
        ...(currentActor ? [currentActor.role] : []),
        ...(currentActor?.userRoles.map((item) => item.role) ?? []),
      ])
      if (!currentActor || currentActor.isBanned || (!currentRoles.has(Role.ADMIN) && !currentRoles.has(Role.FOUNDER))) {
        throw new Error('ADMIN_ACCESS_REVOKED')
      }

      const currentSeries = await tx.series.findUnique({
        where: { id: seriesId },
        include: {
          owner: { select: { role: true, userRoles: { select: { role: true } } } },
          creator: { select: { user: { select: { role: true, userRoles: { select: { role: true } } } } } },
        },
      })
      if (!currentSeries) throw new Error('SERIES_NOT_FOUND')
      const currentOwnerRoles = new Set<Role>([
        ...(currentSeries.owner ? [currentSeries.owner.role] : []),
        ...(currentSeries.owner?.userRoles.map((item) => item.role) ?? []),
        ...(currentSeries.creator?.user ? [currentSeries.creator.user.role] : []),
        ...(currentSeries.creator?.user?.userRoles.map((item) => item.role) ?? []),
      ])
      if (currentOwnerRoles.has(Role.FOUNDER) && !currentRoles.has(Role.FOUNDER)) {
        throw new Error('FOUNDER_CONTENT_PROTECTED')
      }

      const duplicate = await tx.chapter.findFirst({
        where: { seriesId, chapterNumber },
        select: { id: true },
      })
      if (duplicate) throw new Error('CHAPTER_NUMBER_ALREADY_EXISTS')

      const created = await tx.chapter.create({
        data: { seriesId, chapterNumber, title, coinPrice },
      })
      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          action: 'CHAPTER_CREATED',
          targetId: created.id,
          targetType: 'CHAPTER',
          details: { seriesId, seriesTitle: currentSeries.title, chapterNumber, title, coinPrice },
        },
      })
      return created
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    return NextResponse.json(
      { success: true, message: 'Chapter berhasil dibuat', data: chapter },
      { status: 201 },
    )
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'FOUNDER_CONTENT_PROTECTED') {
      return NextResponse.json({ success: false, message: 'Karya milik Founder hanya dapat dikelola Founder.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'SERIES_NOT_FOUND') {
      return NextResponse.json({ success: false, message: 'Series tidak ditemukan.' }, { status: 404 })
    }
    if (error instanceof Error && error.message === 'CHAPTER_NUMBER_ALREADY_EXISTS') {
      return NextResponse.json(
        { success: false, code: 'CHAPTER_NUMBER_ALREADY_EXISTS', message: 'Nomor chapter tersebut sudah digunakan dalam series ini.' },
        { status: 409 },
      )
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return NextResponse.json({ success: false, message: 'Data chapter atau izin pengelola berubah bersamaan. Muat ulang lalu coba lagi.' }, { status: 409 })
    }
    console.error('ADMIN CHAPTERS POST ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal membuat chapter' }, { status: 500 })
  }
  })
}
