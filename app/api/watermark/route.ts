import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { WatermarkService } from '@/lib/watermark/watermark.service'
import { z } from 'zod'
import { isActiveUser } from '@/lib/users/is-active-user'

const watermarkSchema = z.object({
  image: z.string(), // base64
  userId: z.string(),
  username: z.string(),
  timestamp: z.number(),
})

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const body = await req.json()
    const validated = watermarkSchema.parse(body)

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
    if (!actor || actor.isBanned || !active) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat menggunakan watermark.' }, { status: 403 })
    }

    // Verify user can watermark this image.
    if (validated.userId !== session.user.id && !roles.has('ADMIN') && !roles.has('FOUNDER')) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    const base64Data = validated.image.split(',')[1] || validated.image
    const buffer = Buffer.from(base64Data, 'base64')

    const watermarkedBuffer = await WatermarkService.applyWatermark(
      buffer,
      validated.userId,
      validated.username,
      validated.timestamp
    )

    const watermarkedBase64 = watermarkedBuffer.toString('base64')

    return NextResponse.json({
      success: true,
      data: {
        image: `data:${WatermarkService.getOutputMimeTypeFromBuffer(watermarkedBuffer)};base64,${watermarkedBase64}`,
      },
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
