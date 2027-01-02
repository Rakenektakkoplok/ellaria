import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { z } from 'zod'
import { isActiveUser } from '@/lib/users/is-active-user'

const updateSchema = z.object({
  status: z.enum(['ACCEPTED', 'REJECTED', 'COMPLETED']),
  note: z.string().optional(),
})

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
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
      db.user.findUnique({
        where: { id: session.user.id },
        select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
      }),
      isActiveUser(session.user.id, db),
    ])
    const roles = new Set(actor ? [actor.role, ...actor.userRoles.map((item) => item.role)] : [])

    // Only active admin and founder accounts can update request status.
    if (!actor || actor.isBanned || !active || (!roles.has('ADMIN') && !roles.has('FOUNDER'))) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    const validated = updateSchema.parse(body)

    const request = await db.request.update({
      where: { id: routeParams.id },
      data: {
        status: validated.status,
        adminNote: validated.note,
        updatedAt: new Date(),
      },
    })

    // Notify user
    await db.notification.create({
      data: {
        userId: request.userId,
        type: 'REQUEST_UPDATED',
        title: 'Status Request Diperbarui',
        message: `Request "${request.title}" telah ${validated.status.toLowerCase()}`,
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
  })
}
