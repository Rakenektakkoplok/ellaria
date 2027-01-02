import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { Prisma, Role } from '@prisma/client'
import type { PrismaClient } from '@prisma/client'
import { isActiveUser } from '@/lib/users/is-active-user'

function getSeriesSlug(link: string): string | null {
  const prefix = "/series/"
  if (!link.startsWith(prefix)) return null
  const slug = link.slice(prefix.length)
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? slug : null
}
async function isPublishedSeriesLink(link: string, db: PrismaClient): Promise<boolean> {
  const slug = getSeriesSlug(link)
  if (!slug) return false
  const series = await db.series.findFirst({
    where: { slug, published: true },
    select: { id: true },
  })
  return Boolean(series)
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

function isOwnedBannerImage(value: string): boolean {
  try {
    const url = new URL(value)
    const parts = url.pathname.split('/').filter(Boolean)
    return url.protocol === 'https:' &&
      url.hostname === 'res.cloudinary.com' &&
      url.search === '' &&
      url.hash === '' &&
      Boolean(process.env.CLOUDINARY_CLOUD_NAME) &&
      parts[0] === process.env.CLOUDINARY_CLOUD_NAME &&
      parts[1] === 'image' &&
      parts[2] === 'upload' &&
      parts.some((part, index) => part === 'ellaria' && parts[index + 1] === 'banners')
  } catch {
    return false
  }
}

async function isAdmin(db: PrismaClient): Promise<boolean> {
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

  const active = user ? await isActiveUser(session.user.id, db) : false
  if (!user || user.isBanned || !active) return false

  const roles = new Set<Role>([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])

  return roles.has(Role.ADMIN) || roles.has(Role.FOUNDER)
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    if (!(await isAdmin(db))) {
      return NextResponse.json({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })
    }

    const banners = await db.banner.findMany({
      orderBy: { order: 'asc' },
    })

    return NextResponse.json({ success: true, data: banners })
  } catch (error) {
    console.error(error)
    return NextResponse.json({ success: false, message: 'Gagal mengambil banner' }, { status: 500 })
  }
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    if (!(await isAdmin(db))) {
      return NextResponse.json({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })
    }

    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    const body = await req.json()

    const title = String(body.title || '').trim()
    const description = String(body.description || '').trim()
    const image = String(body.image || '').trim()
    const link = String(body.link || '').trim()
    const order = Number(body.order || 0)

    if (description.length > 280) {
      return NextResponse.json({ success: false, message: 'Deskripsi maksimal 280 karakter.' }, { status: 400 })
    }

    if (!isOwnedBannerImage(image)) {
      return NextResponse.json({ success: false, message: 'Gambar harus berasal dari upload banner resmi Ellaria.' }, { status: 400 })
    }
    if (!(await isPublishedSeriesLink(link, db))) {
      return NextResponse.json({ success: false, message: 'Pilih series yang sudah dipublikasikan sebagai tujuan banner.' }, { status: 400 })
    }

    const banner = await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, session.user.id)
      const banner = await tx.banner.create({
        data: {
          title: title || null,
          description: description || null,
          image,
          link: link || null,
          order: Number.isFinite(order) ? order : 0,
          isActive: true,
          isPinned: body.isPinned === true,
        },
      })
      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          action: 'BANNER_CREATED',
          targetId: banner.id,
          targetType: 'BANNER',
          details: { title: banner.title, link: banner.link, order: banner.order, isPinned: banner.isPinned },
        },
      })
      return banner
    })

    return NextResponse.json({ success: true, data: banner })
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    console.error(error)
    return NextResponse.json({ success: false, message: 'Gagal membuat banner' }, { status: 500 })
  }
  })
}


export async function PATCH(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    if (!(await isAdmin(db))) {
      return NextResponse.json({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })
    }

    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    const body = await req.json()
    const id = String(body.id || '').trim()
    if (!id) {
      return NextResponse.json({ success: false, message: 'ID banner wajib diisi' }, { status: 400 })
    }

    const data: {
      isActive?: boolean
      title?: string | null
      description?: string | null
      image?: string
      link?: string | null
      order?: number
      isPinned?: boolean
    } = {}

    if (typeof body.isActive === 'boolean') data.isActive = body.isActive
    if (typeof body.isPinned === 'boolean') data.isPinned = body.isPinned
    if ('title' in body) data.title = String(body.title || '').trim() || null
    if ('description' in body) {
      const description = String(body.description || '').trim()
      if (description.length > 280) {
        return NextResponse.json({ success: false, message: 'Deskripsi maksimal 280 karakter.' }, { status: 400 })
      }
      data.description = description || null
    }
    if ('image' in body) {
      const image = String(body.image || '').trim()
      if (!isOwnedBannerImage(image)) return NextResponse.json({ success: false, message: 'Gambar harus berasal dari upload banner resmi Ellaria.' }, { status: 400 })
      data.image = image
    }
    if ('link' in body) {
      const link = String(body.link || '').trim()
      if (!(await isPublishedSeriesLink(link, db))) {
        return NextResponse.json({ success: false, message: 'Pilih series yang sudah dipublikasikan sebagai tujuan banner.' }, { status: 400 })
      }
      data.link = link
    }
    if ('order' in body) {
      const order = Number(body.order)
      if (!Number.isFinite(order)) return NextResponse.json({ success: false, message: 'Urutan banner tidak valid.' }, { status: 400 })
      data.order = order
    }
    if (!Object.keys(data).length) {
      return NextResponse.json({ success: false, message: 'Tidak ada perubahan yang dikirim.' }, { status: 400 })
    }

    const banner = await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, session.user.id)
      const previous = await tx.banner.findUnique({ where: { id } })
      if (!previous) throw new Error('BANNER_NOT_FOUND')
      const updated = await tx.banner.update({ where: { id }, data })
      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          action: 'BANNER_UPDATED',
          targetId: updated.id,
          targetType: 'BANNER',
          details: {
            previous: { title: previous.title, link: previous.link, isActive: previous.isActive, isPinned: previous.isPinned, order: previous.order },
            current: { title: updated.title, link: updated.link, isActive: updated.isActive, isPinned: updated.isPinned, order: updated.order },
          },
        },
      })
      return updated
    })
    return NextResponse.json({ success: true, data: banner })
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'BANNER_NOT_FOUND') {
      return NextResponse.json({ success: false, message: 'Banner tidak ditemukan.' }, { status: 404 })
    }
    console.error(error)
    return NextResponse.json({ success: false, message: 'Gagal memperbarui banner' }, { status: 500 })
  }
  })
}

export async function DELETE(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    if (!(await isAdmin(db))) {
      return NextResponse.json({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })
    }

    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    const id = new URL(req.url).searchParams.get('id')?.trim()
    if (!id) {
      return NextResponse.json({ success: false, message: 'ID banner wajib diisi' }, { status: 400 })
    }

    await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, session.user.id)
      const previous = await tx.banner.findUnique({ where: { id } })
      if (!previous) throw new Error('BANNER_NOT_FOUND')
      await tx.banner.delete({ where: { id } })
      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          action: 'BANNER_DELETED',
          targetId: id,
          targetType: 'BANNER',
          details: { title: previous.title, link: previous.link, image: previous.image },
        },
      })
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'BANNER_NOT_FOUND') {
      return NextResponse.json({ success: false, message: 'Banner tidak ditemukan.' }, { status: 404 })
    }
    console.error(error)
    return NextResponse.json({ success: false, message: 'Gagal menghapus banner' }, { status: 500 })
  }
  })
}
