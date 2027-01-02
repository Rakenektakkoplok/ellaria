import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { getServerSession } from 'next-auth'

import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { createAuthOptions } from '@/lib/auth/auth'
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
  return withRuntimePrisma(async (db) => {
  const { slug, chapterId } = await params

  let maintenanceEnabled = true

  try {
    const maintenance = await getReadingMaintenance(db)
    maintenanceEnabled = maintenance.enabled
  } catch {
    redirect(ROUTES.readerMaintenance)
  }

  if (maintenanceEnabled) {
    redirect(ROUTES.readerMaintenance)
  }

  const chapter = await db.chapter.findFirst({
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

  const session = await getServerSession(createAuthOptions(db))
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
      const entitlement = await db.chapterEntitlement.findUnique({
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

  const chapters = await db.chapter.findMany({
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



      <CommentsSection chapterId={chapter.id} />
    </>
  )
  })
}
