import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { Role } from '@prisma/client'
import { z } from 'zod'

const announcementSchema = z.object({
  content: z.string().min(1),
  isActive: z.boolean().default(true),
})

async function requireAdmin(): Promise<boolean> {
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

  return roles.has(Role.ADMIN) || roles.has(Role.MODERATOR) || roles.has(Role.FOUNDER)
}

export async function GET() {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses' },
        { status: 403 }
      )
    }

    const announcements = await prisma.announcement.findMany({
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json({ success: true, data: announcements })
  } catch (error) {
    console.error('ADMIN ANNOUNCEMENTS GET ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal mengambil pengumuman' },
      { status: 500 }
    )
  }
}

export async function POST(req: Request) {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses' },
        { status: 403 }
      )
    }

    const body = await req.json()
    const validated = announcementSchema.parse(body)
    const announcement = await prisma.announcement.create({ data: validated })

    return NextResponse.json(
      { success: true, data: announcement },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Input tidak valid' },
        { status: 400 }
      )
    }
    console.error('ADMIN ANNOUNCEMENTS POST ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal membuat pengumuman' },
      { status: 500 }
    )
  }
}

export async function PUT(req: Request) {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses' },
        { status: 403 }
      )
    }

    const body = await req.json()
    const { id, ...data } = body

    if (!id) {
      return NextResponse.json(
        { success: false, message: 'id diperlukan' },
        { status: 400 }
      )
    }

    const validated = announcementSchema.partial().parse(data)
    const announcement = await prisma.announcement.update({
      where: { id: String(id) },
      data: validated,
    })

    return NextResponse.json({ success: true, data: announcement })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Input tidak valid' },
        { status: 400 }
      )
    }
    console.error('ADMIN ANNOUNCEMENTS PUT ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal memperbarui pengumuman' },
      { status: 500 }
    )
  }
}

export async function DELETE(req: Request) {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses' },
        { status: 403 }
      )
    }

    const id = new URL(req.url).searchParams.get('id')
    if (!id) {
      return NextResponse.json(
        { success: false, message: 'id diperlukan' },
        { status: 400 }
      )
    }

    await prisma.announcement.delete({ where: { id } })

    return NextResponse.json({
      success: true,
      message: 'Announcement dihapus',
    })
  } catch (error) {
    console.error('ADMIN ANNOUNCEMENTS DELETE ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal menghapus pengumuman' },
      { status: 500 }
    )
  }
}
