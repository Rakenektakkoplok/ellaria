import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const schema = z.object({
  chapterId: z.string().min(1),
  action: z.enum(['start', 'claim']),
})

async function authUser() {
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
      id: true, isPublished: true, isPremium: true, isLocked: true,
      coinPrice: true, waitEnabled: true, waitSeconds: true,
      series: { select: {
        published: true, is18Plus: true, ownerId: true,
        creator: { select: { userId: true } },
      } },
    },
  })

  if (!chapter || !chapter.isPublished || !chapter.series.published || chapter.series.is18Plus) {
    return { response: NextResponse.json({ success: false, message: 'Chapter tidak tersedia.' }, { status: 404 }) }
  }

  const isOwner = chapter.series.ownerId === userId || chapter.series.creator?.userId === userId
  if (isOwner || (!chapter.isPremium && !chapter.isLocked) || chapter.coinPrice <= 0 || !chapter.waitEnabled) {
    return { response: NextResponse.json({ success: false, message: 'Opsi tunggu gratis tidak tersedia untuk chapter ini.' }, { status: 409 }) }
  }
  return { chapter }
}

export async function GET(req: Request) {
  try {
    const auth = await authUser()
    if ('response' in auth) return auth.response

    const chapterId = new URL(req.url).searchParams.get('chapterId')
    if (!chapterId) return NextResponse.json({ success: false, message: 'chapterId wajib diisi.' }, { status: 400 })

    const context = await getWaitableChapter(chapterId, auth.userId)
    if ('response' in context) return context.response

    const wait = await prisma.chapterWait.findUnique({
      where: { userId_chapterId: { userId: auth.userId, chapterId } },
      select: { unlockedAt: true },
    })
    if (!wait) return NextResponse.json({ success: true, waiting: false })

    return NextResponse.json({
      success: true,
      waiting: true,
      availableAt: wait.unlockedAt.toISOString(),
      remainingSeconds: Math.max(0, Math.ceil((wait.unlockedAt.getTime() - Date.now()) / 1000)),
    })
  } catch (error) {
    console.error('GET CHAPTER WAIT ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memeriksa waktu tunggu.' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const auth = await authUser()
    if ('response' in auth) return auth.response

    const parsed = schema.safeParse(await req.json())
    if (!parsed.success) return NextResponse.json({ success: false, message: 'Permintaan tidak valid.' }, { status: 400 })

    const { chapterId, action } = parsed.data
    const context = await getWaitableChapter(chapterId, auth.userId)
    if ('response' in context) return context.response

    const entitlement = await prisma.chapterEntitlement.findUnique({
      where: { userId_chapterId: { userId: auth.userId, chapterId } },
      select: { id: true },
    })
    if (entitlement) return NextResponse.json({ success: true, unlocked: true })

    if (action === 'start') {
      const existing = await prisma.chapterWait.findUnique({
        where: { userId_chapterId: { userId: auth.userId, chapterId } },
        select: { unlockedAt: true },
      })
      const availableAt = existing?.unlockedAt ?? new Date(Date.now() + Math.max(0, context.chapter.waitSeconds) * 1000)
      if (!existing) {
        await prisma.chapterWait.create({
          data: { userId: auth.userId, chapterId, unlockedAt: availableAt },
        })
      }
      return NextResponse.json({
        success: true,
        waiting: true,
        availableAt: availableAt.toISOString(),
        remainingSeconds: Math.max(0, Math.ceil((availableAt.getTime() - Date.now()) / 1000)),
      })
    }

    const wait = await prisma.chapterWait.findUnique({
      where: { userId_chapterId: { userId: auth.userId, chapterId } },
      select: { unlockedAt: true },
    })
    if (!wait) return NextResponse.json({ success: false, message: 'Mulai waktu tunggu terlebih dahulu.' }, { status: 409 })

    const remainingSeconds = Math.ceil((wait.unlockedAt.getTime() - Date.now()) / 1000)
    if (remainingSeconds > 0) {
      return NextResponse.json({ success: false, message: 'Waktu tunggu belum selesai.', remainingSeconds }, { status: 425 })
    }

    await prisma.$transaction(async (tx) => {
      await tx.chapterEntitlement.upsert({
        where: { userId_chapterId: { userId: auth.userId, chapterId } },
        create: { userId: auth.userId, chapterId },
        update: {},
      })
      await tx.chapterWait.deleteMany({ where: { userId: auth.userId, chapterId } })
    })

    return NextResponse.json({ success: true, unlocked: true, message: 'Waktu tunggu selesai. Chapter berhasil dibuka gratis.' })
  } catch (error) {
    console.error('POST CHAPTER WAIT ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memproses waktu tunggu chapter.' }, { status: 500 })
  }
}
