import { createHmac, timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const schema = z.object({
  chapterId: z.string().min(1),
  action: z.enum(['start', 'status', 'claim']),
  token: z.string().optional(),
})

type WaitPayload = {
  userId: string
  chapterId: string
  startedAt: number
  availableAt: number
  expiresAt: number
}

function getSecret() {
  return process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET || ''
}

function sign(value: string) {
  const secret = getSecret()
  if (!secret) throw new Error('WAIT_TOKEN_SECRET_MISSING')
  return createHmac('sha256', secret).update(value).digest('base64url')
}

function createToken(payload: WaitPayload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return encoded + '.' + sign(encoded)
}

function verifyToken(token: string, userId: string, chapterId: string): WaitPayload | null {
  const [encoded, signature, extra] = token.split('.')
  if (!encoded || !signature || extra) return null

  let expected: string
  try {
    expected = sign(encoded)
  } catch {
    return null
  }

  const actualBuffer = Buffer.from(signature)
  const expectedBuffer = Buffer.from(expected)
  if (
    actualBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(actualBuffer, expectedBuffer)
  ) return null

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as WaitPayload
    if (
      payload.userId !== userId ||
      payload.chapterId !== chapterId ||
      !Number.isFinite(payload.startedAt) ||
      !Number.isFinite(payload.availableAt) ||
      !Number.isFinite(payload.expiresAt) ||
      payload.expiresAt <= Date.now() ||
      payload.availableAt < payload.startedAt
    ) return null
    return payload
  } catch {
    return null
  }
}

async function authenticate() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return { response: NextResponse.json({ success: false, message: 'Silakan masuk ke Ellaria.' }, { status: 401 }) }
  }
  if (session.user.isBanned || !(await isActiveUser(session.user.id))) {
    return { response: NextResponse.json({ success: false, message: 'Akun tidak dapat menggunakan fitur ini.' }, { status: 403 }) }
  }
  return { userId: session.user.id }
}

async function getWaitableChapter(chapterId: string, userId: string) {
  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: {
      id: true,
      isPublished: true,
      isPremium: true,
      isLocked: true,
      coinPrice: true,
      waitEnabled: true,
      waitSeconds: true,
      series: {
        select: {
          published: true,
          is18Plus: true,
          ownerId: true,
          creator: { select: { userId: true } },
        },
      },
    },
  })

  if (!chapter || !chapter.isPublished || !chapter.series.published || chapter.series.is18Plus) {
    return { response: NextResponse.json({ success: false, message: 'Chapter tidak tersedia.' }, { status: 404 }) }
  }

  const isOwner = chapter.series.ownerId === userId || chapter.series.creator?.userId === userId
  if (
    isOwner ||
    (!chapter.isPremium && !chapter.isLocked) ||
    chapter.coinPrice <= 0 ||
    !chapter.waitEnabled
  ) {
    return { response: NextResponse.json({ success: false, message: 'Opsi tunggu gratis tidak tersedia untuk chapter ini.' }, { status: 409 }) }
  }

  return { chapter }
}

export async function POST(req: Request) {
  try {
    const auth = await authenticate()
    if ('response' in auth) return auth.response

    const parsed = schema.safeParse(await req.json())
    if (!parsed.success) {
      return NextResponse.json({ success: false, message: 'Permintaan tidak valid.' }, { status: 400 })
    }

    const { chapterId, action, token } = parsed.data
    const context = await getWaitableChapter(chapterId, auth.userId)
    if ('response' in context) return context.response

    const entitlement = await prisma.chapterEntitlement.findUnique({
      where: { userId_chapterId: { userId: auth.userId, chapterId } },
      select: { id: true },
    })
    if (entitlement) return NextResponse.json({ success: true, unlocked: true })

    if (action === 'start') {
      const now = Date.now()
      const waitSeconds = Math.max(0, context.chapter.waitSeconds)
      const payload: WaitPayload = {
        userId: auth.userId,
        chapterId,
        startedAt: now,
        availableAt: now + waitSeconds * 1000,
        expiresAt: now + (waitSeconds + 7 * 24 * 60 * 60) * 1000,
      }
      return NextResponse.json({
        success: true,
        waiting: true,
        token: createToken(payload),
        availableAt: new Date(payload.availableAt).toISOString(),
        remainingSeconds: waitSeconds,
      })
    }

    if (!token) {
      return NextResponse.json({ success: false, message: 'Sesi waktu tunggu tidak ditemukan.' }, { status: 400 })
    }

    const payload = verifyToken(token, auth.userId, chapterId)
    if (!payload) {
      return NextResponse.json({ success: false, message: 'Sesi waktu tunggu tidak valid atau sudah kedaluwarsa. Mulai ulang waktu tunggu.' }, { status: 410 })
    }

    const remainingSeconds = Math.ceil((payload.availableAt - Date.now()) / 1000)
    if (action === 'status') {
      return NextResponse.json({
        success: true,
        waiting: true,
        token,
        availableAt: new Date(payload.availableAt).toISOString(),
        remainingSeconds: Math.max(0, remainingSeconds),
      })
    }

    if (remainingSeconds > 0) {
      return NextResponse.json({
        success: false,
        message: 'Waktu tunggu belum selesai.',
        remainingSeconds,
      }, { status: 425 })
    }

    await prisma.chapterEntitlement.upsert({
      where: { userId_chapterId: { userId: auth.userId, chapterId } },
      create: { userId: auth.userId, chapterId },
      update: {},
    })

    return NextResponse.json({
      success: true,
      unlocked: true,
      message: 'Waktu tunggu selesai. Chapter berhasil dibuka gratis.',
    })
  } catch (error) {
    console.error('POST CHAPTER WAIT ERROR:', error)
    if (error instanceof Error && error.message === 'WAIT_TOKEN_SECRET_MISSING') {
      return NextResponse.json({ success: false, message: 'Sistem waktu tunggu belum dikonfigurasi.' }, { status: 503 })
    }
    return NextResponse.json({ success: false, message: 'Gagal memproses waktu tunggu chapter.' }, { status: 500 })
  }
}
