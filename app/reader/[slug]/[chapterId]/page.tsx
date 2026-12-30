import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { getServerSession } from 'next-auth'

import { prisma } from '@/lib/db/prisma'
import { authOptions } from '@/lib/auth/auth'
import MangaReader from '@/components/reader/MangaReader'
import NovelReader from '@/components/reader/NovelReader'
import CommentsSection from '@/components/reader/CommentsSection'
import UnlockChapter from '@/components/reader/UnlockChapter'
import ViewTracker from '@/components/series/ViewTracker'
import { getStorageProvider } from '@/lib/storage/provider'
import { getReadingMaintenance } from '@/lib/maintenance/reading'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Reader',
  description: 'Baca chapter di Ellaria.',
  robots: {
    index: false,
    follow: false,
    noarchive: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
}

type PageProps = {
  params: Promise<{
    slug: string
    chapterId: string
  }>
}

export const dynamic = 'force-dynamic'

export default async function ReaderPage({ params }: PageProps) {
  const { slug, chapterId } = await params

  let maintenanceEnabled = true

  try {
    const maintenance = await getReadingMaintenance()
    maintenanceEnabled = maintenance.enabled
  } catch {
    redirect(ROUTES.readerMaintenance)
  }

  if (maintenanceEnabled) {
    redirect(ROUTES.readerMaintenance)
  }

  const chapter = await prisma.chapter.findFirst({
    where: {
      id: chapterId,
      isPublished: true,
      series: {
        slug,
        published: true,
      },
    },
    include: {
      series: {
        include: {
          creator: {
            select: {
              userId: true,
            },
          },
        },
      },
      images: {
        orderBy: {
          pageNumber: 'asc',
        },
      },
    },
  })

  if (!chapter) notFound()

  // Konten berlabel 18+ tidak boleh disajikan melalui reader umum.
  if (chapter.series.is18Plus) notFound()

  const session = await getServerSession(authOptions)
  const userId = session?.user?.id
  const userRoles = Array.isArray(session?.user?.roles)
    ? session.user.roles
    : []

  const isPrivileged =
    session?.user?.role === 'ADMIN' ||
    session?.user?.role === 'FOUNDER' ||
    userRoles.includes('ADMIN') ||
    userRoles.includes('FOUNDER')

  const isOwner =
    Boolean(userId) &&
    (
      chapter.series.ownerId === userId ||
      chapter.series.creator?.userId === userId
    )

  const coinPrice = Number(chapter.coinPrice || 0)
  const requiresUnlock =
    Boolean(chapter.isPremium || chapter.isLocked) &&
    coinPrice > 0

  if (requiresUnlock && !isOwner && !isPrivileged) {
    let hasEntitlement = false

    if (userId && !session?.user?.isBanned) {
      const entitlement = await prisma.chapterEntitlement.findUnique({
        where: {
          userId_chapterId: {
            userId,
            chapterId: chapter.id,
          },
        },
        select: {
          id: true,
        },
      })

      hasEntitlement = Boolean(entitlement)
    }

    if (!hasEntitlement) {
      return (
        <UnlockChapter
          chapterId={chapter.id}
          coinPrice={coinPrice}
          waitEnabled={chapter.waitEnabled}
          waitSeconds={chapter.waitSeconds}
        />
      )
    }
  }

  const chapters = await prisma.chapter.findMany({
    where: {
      seriesId: chapter.seriesId,
      isPublished: true,
    },
    select: {
      id: true,
      chapterNumber: true,
    },
    orderBy: [
      { chapterNumber: 'asc' },
      { createdAt: 'asc' },
      { id: 'asc' },
    ],
  })

  const currentIndex = chapters.findIndex(
    (item) => item.id === chapter.id
  )

  const previousChapter =
    currentIndex > 0 ? chapters[currentIndex - 1] : null

  const nextChapter =
    currentIndex >= 0 && currentIndex < chapters.length - 1
      ? chapters[currentIndex + 1]
      : null

  const type = String(
    chapter.contentType || chapter.series.type || ''
  ).toUpperCase()

  const images =
    type === 'NOVEL'
      ? []
      : await Promise.all(
          chapter.images.map(async (image) => ({
            pageNumber: image.pageNumber,
            url: await getStorageProvider().getUrl(image.storageKey),
            width: image.width,
            height: image.height,
          }))
        )

  const orderedImages = images.sort((a, b) => a.pageNumber - b.pageNumber)

  return (
    <>
      <ViewTracker chapterId={chapter.id} />
      {type === 'NOVEL' ? (
        <NovelReader
          key={chapter.id}
          seriesId={chapter.seriesId}
          chapterId={chapter.id}
          title={`${chapter.series.title} — Chapter ${chapter.chapterNumber}`}
          content={chapter.content ?? ''}
          backHref={`/series/${encodeURIComponent(slug)}`}
          previousChapterHref={previousChapter ? `/reader/${encodeURIComponent(slug)}/${previousChapter.id}` : null}
          nextChapterHref={nextChapter ? `/reader/${encodeURIComponent(slug)}/${nextChapter.id}` : null}
        />
      ) : (
        <MangaReader
          seriesId={chapter.seriesId}
          chapterId={chapter.id}
          title={`${chapter.series.title} — Chapter ${chapter.chapterNumber}`}
          images={orderedImages}
          coinPrice={coinPrice}
          backHref={`/series/${encodeURIComponent(slug)}`}
          previousChapterHref={previousChapter ? `/reader/${encodeURIComponent(slug)}/${previousChapter.id}` : null}
          nextChapterHref={nextChapter ? `/reader/${encodeURIComponent(slug)}/${nextChapter.id}` : null}
        />
      )}

      {type !== 'NOVEL' && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center overflow-hidden"
        >
          <div className="select-none -rotate-[28deg] whitespace-nowrap text-[clamp(2rem,9vw,5rem)] font-black tracking-[0.28em] text-white/[0.10]">
            ELLARIA
          </div>
        </div>
      )}

      <nav className="border-t border-pink-100/10 bg-[#302331] px-4 py-6">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          {previousChapter ? (
            <Link
              href={`/reader/${slug}/${previousChapter.id}`}
              className="flex-1 rounded-xl border border-pink-100/10 bg-[#382b37] px-4 py-3 text-center text-sm text-white transition hover:border-pink-200/25 hover:bg-pink-100/[0.10]"
            >
              <span className="block text-xs text-white/40">
                Chapter Sebelumnya
              </span>
              <span className="mt-1 block font-semibold">
                Chapter {previousChapter.chapterNumber}
              </span>
            </Link>
          ) : (
            <div className="flex-1 rounded-xl border border-white/5 px-4 py-3 text-center text-xs text-white/35">
              Chapter pertama
            </div>
          )}

          {nextChapter ? (
            <Link
              href={`/reader/${slug}/${nextChapter.id}`}
              className="flex-1 rounded-xl bg-pink-200 px-4 py-3 text-center text-sm font-semibold text-[#302331] shadow-[0_6px_18px_rgba(231,169,198,0.12)] transition hover:bg-pink-100"
            >
              <span className="block text-xs opacity-65">
                Chapter Berikutnya
              </span>
              <span className="mt-1 block">
                Chapter {nextChapter.chapterNumber}
              </span>
            </Link>
          ) : (
            <div className="flex-1 rounded-xl border border-white/5 px-4 py-3 text-center text-xs text-white/35">
              Chapter terbaru
            </div>
          )}
        </div>
      </nav>

      <CommentsSection chapterId={chapter.id} />
    </>
  )
}
