import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { Role } from '@prisma/client'
import { isActiveUser } from '@/lib/users/is-active-user'

function getSeriesSlug(link: string): string | null {
  const prefix = "/series/"
  if (!link.startsWith(prefix)) return null
  const slug = link.slice(prefix.length)
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? slug : null
}
async function isPublishedSeriesLink(link: string): Promise<boolean> {
  const slug = getSeriesSlug(link)
  if (!slug) return false
  const series = await prisma.series.findFirst({
    where: { slug, published: true },
    select: { id: true },
  })
  return Boolean(series)
}

async function isAdmin(): Promise<boolean> {
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) return false

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = user ? await isActiveUser(session.user.id) : false
  if (!user || user.isBanned || !active) return false

  const roles = new Set<Role>([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])

  return roles.has(Role.ADMIN) || roles.has(Role.FOUNDER)
}

export async function GET() {
  try {
    if (!(await isAdmin())) {
      return NextResponse.json({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })
    }

    const banners = await prisma.banner.findMany({
      orderBy: { order: 'asc' },
    })

    return NextResponse.json({ success: true, data: banners })
  } catch (error) {
    console.error(error)
    return NextResponse.json({ success: false, message: 'Gagal mengambil banner' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    if (!(await isAdmin())) {
      return NextResponse.json({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })
    }

    const body = await req.json()

    const title = String(body.title || '').trim()
    const description = String(body.description || '').trim()
    const image = String(body.image || '').trim()
    const link = String(body.link || '').trim()
    const order = Number(body.order || 0)

    if (description.length > 280) {
      return NextResponse.json({ success: false, message: 'Deskripsi maksimal 280 karakter.' }, { status: 400 })
    }

    if (!image) {
      return NextResponse.json({ success: false, message: 'Image wajib diisi' }, { status: 400 })
    }
    if (!(await isPublishedSeriesLink(link))) {
      return NextResponse.json({ success: false, message: 'Pilih series yang sudah dipublikasikan sebagai tujuan banner.' }, { status: 400 })
    }

    const banner = await prisma.banner.create({
      data: {
        title: title || null,
        description: description || null,
        image,
        link: link || null,
        order: Number.isFinite(order) ? order : 0,
        isActive: true,
      },
    })

    return NextResponse.json({ success: true, data: banner })
  } catch (error) {
    console.error(error)
    return NextResponse.json({ success: false, message: 'Gagal membuat banner' }, { status: 500 })
  }
}


export async function PATCH(req: Request) {
  try {
    if (!(await isAdmin())) {
      return NextResponse.json({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })
    }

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
    } = {}

    if (typeof body.isActive === 'boolean') data.isActive = body.isActive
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
      if (!image) return NextResponse.json({ success: false, message: 'Image wajib diisi' }, { status: 400 })
      data.image = image
    }
    if ('link' in body) {
      const link = String(body.link || '').trim()
      if (!(await isPublishedSeriesLink(link))) {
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

    const banner = await prisma.banner.update({ where: { id }, data })
    return NextResponse.json({ success: true, data: banner })
  } catch (error) {
    console.error(error)
    return NextResponse.json({ success: false, message: 'Gagal memperbarui banner' }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  try {
    if (!(await isAdmin())) {
      return NextResponse.json({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })
    }

    const id = new URL(req.url).searchParams.get('id')?.trim()
    if (!id) {
      return NextResponse.json({ success: false, message: 'ID banner wajib diisi' }, { status: 400 })
    }

    await prisma.banner.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error(error)
    return NextResponse.json({ success: false, message: 'Gagal menghapus banner' }, { status: 500 })
  }
}
