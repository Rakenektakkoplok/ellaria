import { prisma } from '@/lib/db/prisma'

export async function findAccessibleComment(commentId: string, userId?: string, roles: string[] = []) {
  const comment = await prisma.comment.findFirst({
    where: { id: commentId, isHidden: false },
    select: {
      id: true,
      userId: true,
      series: { select: { published: true, is18Plus: true, ownerId: true, creator: { select: { userId: true } } } },
      chapter: { select: { id: true, isPublished: true, isPremium: true, isLocked: true, coinPrice: true, series: { select: { published: true, is18Plus: true, ownerId: true, creator: { select: { userId: true } } } } } },
    },
  })

  if (!comment) return null
  const parent = comment.chapter?.series ?? comment.series
  if (!parent || !parent.published || parent.is18Plus) return null
  if (comment.chapter && !comment.chapter.isPublished) return null

  const privileged = roles.includes('ADMIN') || roles.includes('FOUNDER')
  const owner = !!userId && (parent.ownerId === userId || parent.creator?.userId === userId)
  const requiresUnlock = !!comment.chapter && (comment.chapter.isPremium || comment.chapter.isLocked) && Number(comment.chapter.coinPrice || 0) > 0

  if (requiresUnlock && !privileged && !owner) {
    if (!userId) return null
    const entitlement = await prisma.chapterEntitlement.findUnique({
      where: { userId_chapterId: { userId, chapterId: comment.chapter?.id ?? '' } },
      select: { id: true },
    })
    if (!entitlement) return null
  }

  return comment
}

export async function canAccessChapterDiscussion(chapterId: string, userId?: string, roles: string[] = []) {
  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: {
      id: true,
      isPublished: true,
      isPremium: true,
      isLocked: true,
      coinPrice: true,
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

  if (!chapter || !chapter.isPublished || !chapter.series.published || chapter.series.is18Plus) return false

  const privileged = roles.includes('ADMIN') || roles.includes('FOUNDER')
  const owner = !!userId && (
    chapter.series.ownerId === userId ||
    chapter.series.creator?.userId === userId
  )
  const requiresUnlock =
    (chapter.isPremium || chapter.isLocked) &&
    Number(chapter.coinPrice || 0) > 0

  if (!requiresUnlock || privileged || owner) return true
  if (!userId) return false

  const entitlement = await prisma.chapterEntitlement.findUnique({
    where: { userId_chapterId: { userId, chapterId: chapter.id } },
    select: { id: true },
  })

  return !!entitlement
}
