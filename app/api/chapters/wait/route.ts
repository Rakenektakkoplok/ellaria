import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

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

function encodeBase64Url(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function decodeBase64Url(value: string) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

async function importWaitSigningKey() {
  const secret = getSecret()
  if (!secret) throw new Error('WAIT_TOKEN_SECRET_MISSING')
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

async function sign(value: string) {
  const key = await importWaitSigningKey()
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value))
  return encodeBase64Url(new Uint8Array(signature))
}

async function createToken(payload: WaitPayload) {
  const encoded = encodeBase64Url(new TextEncoder().encode(JSON.stringify(payload)))
  return encoded + '.' + await sign(encoded)
}

async function verifyToken(token: string, userId: string, chapterId: string): Promise<WaitPayload | null> {
  const [encoded, signature, extra] = token.split('.')
  if (!encoded || !signature || extra) return null

  try {
    const key = await importWaitSigningKey()
    const validSignature = await crypto.subtle.verify(
      'HMAC',
      key,
      decodeBase64Url(signature),
      new TextEncoder().encode(encoded),
    )
    if (!validSignature) return null

    const payload = JSON.parse(new TextDecoder().decode(decodeBase64Url(encoded))) as WaitPayload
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
  } catch (error) {
    if (error instanceof Error && error.message === 'WAIT_TOKEN_SECRET_MISSING') throw error
    return null
  }
}

async function authenticate(db: import('@prisma/client').PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) {
    return { response: NextResponse.json({ success: false, message: 'Silakan masuk ke Ellaria.' }, { status: 401 }) }
  }
  if (session.user.isBanned || !(await isActiveUser(session.user.id, db))) {
    return { response: NextResponse.json({ success: false, message: 'Akun tidak dapat menggunakan fitur ini.' }, { status: 403 }) }
  }
  return { userId: session.user.id }
}

async function getWaitableChapter(chapterId: string, userId: string, db: import('@prisma/client').PrismaClient) {
  const chapter = await db.chapter.findUnique({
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
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await authenticate(db)
    if ('response' in auth) return auth.response

    const parsed = schema.safeParse(await req.json())
    if (!parsed.success) {
      return NextResponse.json({ success: false, message: 'Permintaan tidak valid.' }, { status: 400 })
    }

    const { chapterId, action, token } = parsed.data
    const context = await getWaitableChapter(chapterId, auth.userId, db)
    if ('response' in context) return context.response

    const entitlement = await db.chapterEntitlement.findUnique({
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
        token: await createToken(payload),
        availableAt: new Date(payload.availableAt).toISOString(),
        remainingSeconds: waitSeconds,
      })
    }

    if (!token) {
      return NextResponse.json({ success: false, message: 'Sesi waktu tunggu tidak ditemukan.' }, { status: 400 })
    }

    const payload = await verifyToken(token, auth.userId, chapterId)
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

    await db.chapterEntitlement.upsert({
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
  })
}
