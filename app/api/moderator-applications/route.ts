import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'


const applicationSchema = z.object({
  motivation: z.string().trim().min(30, 'Motivasi minimal 30 karakter.').max(2000),
  experience: z.string().trim().max(2000).optional().default(''),
  availability: z.string().trim().min(3, 'Ketersediaan wajib diisi.').max(500),
})

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401 },
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json({ success: false, message: 'Akun tidak tersedia.' }, { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
    }

    const applications = await db.$queryRaw<
      Array<{
        id: string
        motivation: string
        experience: string | null
        availability: string
        status: string
        reviewNote: string | null
        createdAt: Date
        reviewedAt: Date | null
      }>
    >`
      SELECT
        "id",
        "motivation",
        "experience",
        "availability",
        "status",
        "reviewNote",
        "createdAt",
        "reviewedAt"
      FROM "ModeratorApplication"
      WHERE "userId" = ${session.user.id}
      ORDER BY "createdAt" DESC
      LIMIT 10
    `

    return NextResponse.json({ success: true, data: applications }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('MODERATOR_APPLICATION_GET_ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal mengambil status pengajuan.' },
      { status: 500 },
    )
  }
  })
}}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401 },
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json({ success: false, message: 'Akun yang dibatasi tidak dapat mengajukan moderator.' }, { status: 403 })
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        role: true,
        isBanned: true,
        userRoles: { select: { role: true } },
      },
    })

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Akun yang dibatasi tidak dapat mengajukan moderator.' },
        { status: 403 },
      )
    }

    const roles = new Set([
      user.role,
      ...user.userRoles.map((item) => item.role),
    ])
    if (roles.has('MODERATOR') || roles.has('ADMIN') || roles.has('FOUNDER')) {
      return NextResponse.json(
        { success: false, message: 'Akun ini sudah memiliki akses staf.' },
        { status: 409 },
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format pengajuan tidak valid.' }, { status: 400 })
    }
    const parsed = applicationSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: parsed.error.issues[0]?.message ?? 'Data pengajuan tidak valid.',
        },
        { status: 400 },
      )
    }

    const existing = await db.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "ModeratorApplication"
      WHERE "userId" = ${session.user.id}
        AND "status" = 'PENDING'
      LIMIT 1
    `

    if (existing.length > 0) {
      return NextResponse.json(
        { success: false, message: 'Kamu masih memiliki pengajuan yang sedang diproses.' },
        { status: 409 },
      )
    }

    const id = crypto.randomUUID()
    const [application] = await db.$queryRaw<
      Array<{
        id: string
        status: string
        createdAt: Date
      }>
    >`
      INSERT INTO "ModeratorApplication" (
        "id",
        "userId",
        "motivation",
        "experience",
        "availability",
        "status",
        "createdAt",
        "updatedAt"
      )
      VALUES (
        ${id},
        ${session.user.id},
        ${parsed.data.motivation},
        ${parsed.data.experience || null},
        ${parsed.data.availability},
        'PENDING',
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
      )
      RETURNING "id", "status", "createdAt"
    `

    return NextResponse.json(
      {
        success: true,
        message: 'Pengajuan moderator berhasil dikirim.',
        data: application,
      },
      { status: 201 },
    )
  } catch (error) {
    console.error('MODERATOR_APPLICATION_POST_ERROR:', error)

    // The partial unique index prevents two pending applications for one user.
    const prismaCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String(error.code)
        : ''
    const databaseCode =
      typeof error === 'object' && error !== null && 'meta' in error &&
      typeof error.meta === 'object' && error.meta !== null && 'code' in error.meta
        ? String(error.meta.code)
        : ''

    if (prismaCode === 'P2002' || databaseCode === '23505' || prismaCode === 'P2010' && databaseCode === '23505') {
      return NextResponse.json(
        { success: false, message: 'Kamu masih memiliki pengajuan yang sedang diproses.' },
        { status: 409 },
      )
    }

    return NextResponse.json(
      { success: false, message: 'Gagal mengirim pengajuan. Coba lagi nanti.' },
      { status: 500 },
    )
  }
  })
}}
