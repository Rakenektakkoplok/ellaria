import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { Role } from '@prisma/client'
import { isActiveUser } from '@/lib/users/is-active-user'
import { z } from 'zod'
import type { PrismaClient } from '@prisma/client'

const announcementSchema = z.object({
  content: z.string().trim().min(1).max(2000),
  isActive: z.boolean().default(true),
})

async function requireAdmin(db: PrismaClient): Promise<string | null> {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) return null

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = user ? await isActiveUser(session.user.id, db) : false
  if (!user || user.isBanned || !active) return null

  const roles = new Set<Role>([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])

  return roles.has(Role.ADMIN) || roles.has(Role.FOUNDER) ? session.user.id : null
}

async function assertAdminInTransaction(tx: import('@prisma/client').Prisma.TransactionClient, userId: string) {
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

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const actorId = await requireAdmin(db)
    if (!actorId) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses' },
        { status: 403 }
      )
    }

    const announcements = await db.announcement.findMany({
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
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const actorId = await requireAdmin(db)
    if (!actorId) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses' },
        { status: 403 }
      )
    }

    let body: unknown
    try { body = await req.json() } catch { return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 }) }
    const validated = announcementSchema.parse(body)
    const announcement = await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, actorId)
      const created = await tx.announcement.create({ data: validated })
      await tx.auditLog.create({ data: { userId: actorId, action: 'ANNOUNCEMENT_CREATED', targetId: created.id, targetType: 'ANNOUNCEMENT', details: { content: created.content, isActive: created.isActive } } })
      return created
    })

    return NextResponse.json(
      { success: true, data: announcement },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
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
  })
}

export async function PUT(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const actorId = await requireAdmin(db)
    if (!actorId) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses' },
        { status: 403 }
      )
    }

    let body: unknown
    try { body = await req.json() } catch { return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 }) }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, message: 'Format data tidak valid.' }, { status: 400 })
    }
    const { id, ...data } = body as Record<string, unknown>

    if (typeof id !== 'string' || !id.trim()) {
      return NextResponse.json(
        { success: false, message: 'id diperlukan' },
        { status: 400 }
      )
    }

    const validated = announcementSchema.partial().parse(data)
    if (Object.keys(validated).length === 0) {
      return NextResponse.json({ success: false, message: 'Tidak ada perubahan untuk disimpan.' }, { status: 400 })
    }
    const announcement = await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, actorId)
      const previous = await tx.announcement.findUnique({ where: { id: id.trim() } })
      if (!previous) throw new Error('ANNOUNCEMENT_NOT_FOUND')
      const updated = await tx.announcement.update({ where: { id: id.trim() }, data: validated })
      await tx.auditLog.create({ data: { userId: actorId, action: 'ANNOUNCEMENT_UPDATED', targetId: updated.id, targetType: 'ANNOUNCEMENT', details: { previousContent: previous.content, content: updated.content, previousIsActive: previous.isActive, isActive: updated.isActive } } })
      return updated
    })

    return NextResponse.json({ success: true, data: announcement })
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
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
  })
}

export async function DELETE(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const actorId = await requireAdmin(db)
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

    await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, actorId)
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
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'ANNOUNCEMENT_NOT_FOUND') return NextResponse.json({ success: false, message: 'Pengumuman tidak ditemukan.' }, { status: 404 })
    console.error('ADMIN ANNOUNCEMENTS DELETE ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal menghapus pengumuman' },
      { status: 500 }
    )
  }
  })
}
