import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { Role } from '@prisma/client'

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

  if (!user || user.isBanned) return false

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
    if (!id || typeof body.isActive !== 'boolean') {
      return NextResponse.json({ success: false, message: 'ID dan status banner wajib diisi' }, { status: 400 })
    }

    const banner = await prisma.banner.update({
      where: { id },
      data: { isActive: body.isActive },
    })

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
