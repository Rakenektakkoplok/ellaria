import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Role } from '@prisma/client'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getStorageProvider } from '@/lib/storage/provider'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ chapterId: string }> }

export async function DELETE(_req: Request, { params }: Context) {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id
    if (!userId) {
      return NextResponse.json({ success: false, message: 'Silakan login terlebih dahulu.' }, { status: 401 })
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
    })
    const active = await isActiveUser(userId)
    if (!user || user.isBanned || !active) {
      return NextResponse.json({ success: false, message: 'Akun tidak diizinkan mengelola chapter.' }, { status: 403 })
    }

    const roles = new Set<Role>([user.role, ...user.userRoles.map((item) => item.role)])
    const canManage = roles.has(Role.CREATOR) || roles.has(Role.ADMIN) || roles.has(Role.FOUNDER)
    const canManageAll = roles.has(Role.ADMIN) || roles.has(Role.FOUNDER)
    if (!canManage) {
      return NextResponse.json({ success: false, message: 'Akses Creator diperlukan.' }, { status: 403 })
    }

    const { chapterId } = await params
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      include: {
        series: { select: { id: true, title: true, ownerId: true, creator: { select: { userId: true } } } },
        images: { select: { storageKey: true } },
      },
    })
    if (!chapter) {
      return NextResponse.json({ success: false, message: 'Chapter tidak ditemukan.' }, { status: 404 })
    }

    const isOwner = chapter.series.ownerId === userId || chapter.series.creator?.userId === userId
    if (!isOwner && !canManageAll) {
      return NextResponse.json({ success: false, message: 'Kamu tidak memiliki akses ke chapter ini.' }, { status: 403 })
    }

    await prisma.$transaction(async (tx) => {
      const [earningsCount, entitlementCount] = await Promise.all([
        tx.creatorEarning.count({ where: { chapterId } }),
        tx.chapterEntitlement.count({ where: { chapterId } }),
      ])

      if (earningsCount > 0 || entitlementCount > 0) {
        throw new Error('CHAPTER_HAS_FINANCIAL_HISTORY')
      }

      await tx.auditLog.create({
        data: {
          userId,
          action: 'CHAPTER_DELETED',
          targetId: chapter.id,
          targetType: 'CHAPTER',
          details: {
            chapterNumber: chapter.chapterNumber,
            title: chapter.title,
            seriesId: chapter.seriesId,
            seriesTitle: chapter.series.title,
            imageCount: chapter.images.length,
          },
        },
      })
      await tx.chapter.delete({ where: { id: chapterId } })
    }, { isolationLevel: 'Serializable' })

    const keys = chapter.images.map((image) => image.storageKey).filter(Boolean)
    let warning: string | null = null
    if (keys.length) {
      try {
        const storage = getStorageProvider()
        const results = await Promise.allSettled(keys.map((key) => storage.delete(key)))
        const failed = results.filter((result) => result.status === 'rejected').length
        if (failed) warning = `${failed} file halaman belum berhasil dibersihkan dari storage.`
      } catch (error) {
        console.error('CREATOR CHAPTER STORAGE CLEANUP ERROR:', error)
        warning = 'Chapter terhapus, tetapi sebagian file mungkin masih tersimpan di storage.'
      }
    }

    return NextResponse.json({ success: true, message: 'Chapter berhasil dihapus.', warning })
  } catch (error) {
    if (error instanceof Error && error.message === 'CHAPTER_HAS_FINANCIAL_HISTORY') {
      return NextResponse.json({
        success: false,
        code: 'CHAPTER_HAS_FINANCIAL_HISTORY',
        message: 'Chapter memiliki riwayat pendapatan atau pembukaan Premium. Jadikan Draft agar riwayat pembaca dan transaksi tetap aman.',
      }, { status: 409 })
    }

    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return NextResponse.json({
        success: false,
        message: 'Chapter sedang diproses oleh transaksi lain. Coba kembali.',
      }, { status: 409 })
    }

    console.error('CREATOR_CHAPTER_DELETE_ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal menghapus chapter.' }, { status: 500 })
  }
}
