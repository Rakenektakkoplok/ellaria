import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { z } from 'zod'
import { SeriesType } from '@prisma/client'
import type { Prisma } from '@prisma/client'
import { isActiveUser } from '@/lib/users/is-active-user'

const requestSchema = z.object({
  title: z.string().min(1),
  type: z.enum([SeriesType.MANGA, SeriesType.MANHWA, SeriesType.MANHUA, SeriesType.NOVEL, SeriesType.ONE_SHOT]),
  source: z.string().optional(),
  message: z.string().optional(),
})

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    if (!session.user?.id || !(await isActiveUser(session.user.id))) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat membuat request.' }, { status: 403 })
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    const validated = requestSchema.parse(body)

    const request = await prisma.request.create({
      data: {
        userId: session.user.id,
        title: validated.title,
        type: validated.type,
        source: validated.source,
        message: validated.message,
      },
    })

    return NextResponse.json({
      success: true,
      data: request,
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Input tidak valid' },
        { status: 400 }
      )
    }
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    if (!session.user?.id) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
    }
    const [actor, active] = await Promise.all([
      prisma.user.findUnique({
        where: { id: session.user.id },
        select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
      }),
      isActiveUser(session.user.id),
    ])
    if (!actor || actor.isBanned || !active) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengakses request.' }, { status: 403 })
    }
    const roles = new Set([actor.role, ...actor.userRoles.map((item) => item.role)])

    const url = new URL(req.url)
    const status = url.searchParams.get('status') || 'PENDING'
    const page = Number(url.searchParams.get('page')) || 1
    const limit = Number(url.searchParams.get('limit')) || 20

    const where: Prisma.RequestWhereInput = {}
    if (!roles.has('ADMIN') && !roles.has('FOUNDER')) {
      where.userId = session.user.id
    } else {
      if (status) where.status = status
    }

    const [requests, total] = await Promise.all([
      prisma.request.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              username: true,
              avatar: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.request.count({ where }),
    ])

    return NextResponse.json({
      success: true,
      data: {
        requests,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      },
    })
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
}
