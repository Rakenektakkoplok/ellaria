import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { getStorageProvider } from '@/lib/storage/provider'
import { Role } from '@prisma/client'
import { z } from 'zod'

const updateSchema = z.object({
  chapterNumber: z.number().min(0).optional(),
  title: z.string().nullable().optional(),
  contentType: z.enum(['IMAGE', 'NOVEL']).optional(),
  wordCount: z.number().int().min(0).optional(),
  coinPrice: z.number().int().min(0).optional(),
  isPremium: z.boolean().optional(),
  isLocked: z.boolean().optional(),
  waitEnabled: z.boolean().optional(),
  waitSeconds: z.number().int().min(0).optional(),
  isPublished: z.boolean().optional(),
})

async function authorized() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return false

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      isBanned: true,
      role: true,
      userRoles: { select: { role: true } },
    },
  })

  if (!user || user.isBanned) return false

  const roles = new Set<Role>([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])

  return (
    roles.has(Role.ADMIN) ||
    roles.has(Role.MODERATOR) ||
    roles.has(Role.FOUNDER)
  )
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    if (!(await authorized())) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
    }
    const validated = updateSchema.parse(await req.json())
    const chapter = await prisma.chapter.update({
      where: { id: params.id },
      data: validated,
    })
    return NextResponse.json({ success: true, data: chapter })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, message: 'Input tidak valid' }, { status: 400 })
    }
    console.error('ADMIN CHAPTER UPDATE ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memperbarui chapter' }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    if (!(await authorized())) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: params.id },
      include: { images: { select: { storageKey: true } } },
    })
    if (!chapter) {
      return NextResponse.json({ success: false, message: 'Chapter tidak ditemukan' }, { status: 404 })
    }

    // Hapus record chapter dahulu. Relasi ChapterImage memakai onDelete: Cascade.
    await prisma.chapter.delete({ where: { id: params.id } })

    // Bersihkan objek di storage setelah database berhasil dihapus.
    const keys = chapter.images.map(image => image.storageKey).filter(Boolean)
    if (keys.length) {
      try {
        const storage = getStorageProvider()
        const results = await Promise.allSettled(keys.map(key => storage.delete(key)))
        const failed = results.filter(result => result.status === 'rejected').length
        if (failed) {
          return NextResponse.json({
            success: true,
            message: 'Chapter dihapus, tetapi sebagian file gambar gagal dibersihkan dari storage.',
            warning: `${failed} file gambar masih mungkin tersimpan di storage.`,
          })
        }
      } catch (error) {
        console.error('CHAPTER STORAGE CLEANUP ERROR:', error)
        return NextResponse.json({
          success: true,
          message: 'Chapter dihapus, tetapi file gambar gagal dibersihkan dari storage.',
          warning: 'File gambar mungkin masih tersimpan di storage.',
        })
      }
    }

    return NextResponse.json({ success: true, message: 'Chapter dan halaman berhasil dihapus' })
  } catch (error) {
    console.error('ADMIN CHAPTER DELETE ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal menghapus chapter' }, { status: 500 })
  }
}
