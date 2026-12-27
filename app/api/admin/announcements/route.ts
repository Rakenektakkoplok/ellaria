import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { Role } from '@prisma/client'
import { isActiveUser } from '@/lib/users/is-active-user'
import { z } from 'zod'

const announcementSchema = z.object({
  content: z.string().trim().min(1).max(2000),
  isActive: z.boolean().default(true),
})

async function requireAdmin(): Promise<string | null> {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return null

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = user ? await isActiveUser(session.user.id) : false
  if (!user || user.isBanned || !active) return null

  const roles = new Set<Role>([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])

  return roles.has(Role.ADMIN) || roles.has(Role.FOUNDER) ? session.user.id : null
}

export async function GET() {
  try {
    const actorId = await requireAdmin()
    if (!actorId) {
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
    const actorId = await requireAdmin()
    if (!actorId) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses' },
        { status: 403 }
      )
    }

    const body = await req.json()
    const validated = announcementSchema.parse(body)
    const announcement = await prisma.$transaction(async (tx) => {
      const created = await tx.announcement.create({ data: validated })
      await tx.auditLog.create({ data: { userId: actorId, action: 'ANNOUNCEMENT_CREATED', targetId: created.id, targetType: 'ANNOUNCEMENT', details: { content: created.content, isActive: created.isActive } } })
      return created
    })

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
    const actorId = await requireAdmin()
    if (!actorId) {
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
    if (Object.keys(validated).length === 0) {
      return NextResponse.json({ success: false, message: 'Tidak ada perubahan untuk disimpan.' }, { status: 400 })
    }
    const announcement = await prisma.$transaction(async (tx) => {
      const previous = await tx.announcement.findUnique({ where: { id: String(id) } })
      if (!previous) throw new Error('ANNOUNCEMENT_NOT_FOUND')
      const updated = await tx.announcement.update({ where: { id: String(id) }, data: validated })
      await tx.auditLog.create({ data: { userId: actorId, action: 'ANNOUNCEMENT_UPDATED', targetId: updated.id, targetType: 'ANNOUNCEMENT', details: { previousContent: previous.content, content: updated.content, previousIsActive: previous.isActive, isActive: updated.isActive } } })
      return updated
    })

    return NextResponse.json({ success: true, data: announcement })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Input tidak valid' },
        { status: 400 }
      )
    }
    if (error instanceof Error && error.message === 'ANNOUNCEMENT_NOT_FOUND') return NextResponse.json({ success: false, message: 'Pengumuman tidak ditemukan.' }, { status: 404 })
    console.error('ADMIN ANNOUNCEMENTS PUT ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal memperbarui pengumuman' },
      { status: 500 }
    )
  }
}

export async function DELETE(req: Request) {
  try {
    const actorId = await requireAdmin()
    if (!actorId) {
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

    await prisma.$transaction(async (tx) => {
      const previous = await tx.announcement.findUnique({ where: { id } })
      if (!previous) throw new Error('ANNOUNCEMENT_NOT_FOUND')
      await tx.announcement.delete({ where: { id } })
      await tx.auditLog.create({ data: { userId: actorId, action: 'ANNOUNCEMENT_DELETED', targetId: id, targetType: 'ANNOUNCEMENT', details: { content: previous.content, isActive: previous.isActive } } })
    })

    return NextResponse.json({
      success: true,
      message: 'Announcement dihapus',
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'ANNOUNCEMENT_NOT_FOUND') return NextResponse.json({ success: false, message: 'Pengumuman tidak ditemukan.' }, { status: 404 })
    console.error('ADMIN ANNOUNCEMENTS DELETE ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal menghapus pengumuman' },
      { status: 500 }
    )
  }
}
