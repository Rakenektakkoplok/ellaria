
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import {
  getReadingMaintenance,
  READING_MAINTENANCE_KEY,
} from '@/lib/maintenance/reading'

export const dynamic = 'force-dynamic'

async function requireFounder(db: import('@prisma/client').PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))

  if (!session?.user?.id) {
    return {
      ok: false as const,
      status: 401,
      message: 'Silakan login terlebih dahulu.',
    }
  }

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = user ? await isActiveUser(session.user.id, db) : false
  if (!user || user.isBanned || !active) {
    return {
      ok: false as const,
      status: 403,
      message: 'Akses ditolak.',
    }
  }

  const roles = new Set([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])

  if (!roles.has('FOUNDER')) {
    return {
      ok: false as const,
      status: 403,
      message: 'Fitur ini hanya dapat diakses Founder.',
    }
  }

  return { ok: true as const, userId: session.user.id }
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await requireFounder(db)

    if (!auth.ok) {
      return NextResponse.json(
        { success: false, message: auth.message },
        { status: auth.status },
      )
    }

    const data = await getReadingMaintenance(db)

    return NextResponse.json(
      { success: true, data },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('FOUNDER_READING_MAINTENANCE_GET_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal mengambil pengaturan maintenance.' },
      { status: 500 },
    )
  }
  })
}}

const updateSchema = z.object({
  enabled: z.boolean(),
  message: z.string().trim().min(1).max(500),
  estimatedEndAt: z.string().datetime().nullable(),
})

export async function PATCH(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await requireFounder(db)

    if (!auth.ok) {
      return NextResponse.json(
        { success: false, message: auth.message },
        { status: auth.status },
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format JSON tidak valid.' },
        { status: 400 },
      )
    }

    const parsed = updateSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: parsed.error.issues[0]?.message || 'Data tidak valid.',
        },
        { status: 400 },
      )
    }

    const data = parsed.data

    if (
      data.estimatedEndAt &&
      new Date(data.estimatedEndAt).getTime() <= Date.now()
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Estimasi selesai harus berada di masa mendatang.',
        },
        { status: 400 },
      )
    }

    const value = {
      enabled: data.enabled,
      message: data.message,
      estimatedEndAt: data.estimatedEndAt,
    }

    const saved = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: auth.userId },
        select: { isBanned: true, role: true, userRoles: { select: { role: true } } },
      })
      const actorHasFounder = Boolean(
        actor &&
        !actor.isBanned &&
        (actor.role === 'FOUNDER' || actor.userRoles.some((item) => item.role === 'FOUNDER'))
      )
      if (!actorHasFounder) throw new Error('FOUNDER_ACCESS_REVOKED')

      const setting = await tx.siteSetting.upsert({
        where: { key: READING_MAINTENANCE_KEY },
        create: {
          key: READING_MAINTENANCE_KEY,
          value,
        },
        update: { value },
      })

      await tx.auditLog.create({
        data: {
          userId: auth.userId,
          action: data.enabled
            ? 'READING_MAINTENANCE_ENABLED'
            : 'READING_MAINTENANCE_UPDATED',
          targetType: 'SITE_SETTING',
          targetId: setting.id,
          details: {
            enabled: data.enabled,
            message: data.message,
            estimatedEndAt: data.estimatedEndAt,
          },
        },
      })

      return setting
    })

    return NextResponse.json({
      success: true,
      message: data.enabled
        ? 'Maintenance pembacaan berhasil diaktifkan.'
        : 'Pengaturan maintenance pembacaan berhasil diperbarui.',
      data: {
        ...value,
        updatedAt: saved.updatedAt.toISOString(),
      },
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'FOUNDER_ACCESS_REVOKED') {
      return NextResponse.json(
        { success: false, message: 'Izin Founder sudah tidak tersedia.' },
        { status: 403 },
      )
    }
    console.error('FOUNDER_READING_MAINTENANCE_PATCH_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal menyimpan pengaturan maintenance.' },
      { status: 500 },
    )
  }
  })
}}
      
