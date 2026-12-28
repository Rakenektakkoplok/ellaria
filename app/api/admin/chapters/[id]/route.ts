
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { getStorageProvider } from '@/lib/storage/provider'
import { Role } from '@prisma/client'
import { isActiveUser } from '@/lib/users/is-active-user'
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

const revenuePolicySchema = z.object({
  minCreatorSharePercent: z.number().min(0).max(100),
  maxCreatorSharePercent: z.number().min(0).max(100),
  schemes: z.array(z.object({
    key: z.string(),
    name: z.string(),
    creatorSharePercent: z.number().min(0).max(100),
    active: z.boolean(),
  })),
})

async function hasValidRevenueScheme(creatorUserId: string | null) {
  if (!creatorUserId) return false

  const [profile, setting] = await Promise.all([
    prisma.creatorProfile.findUnique({
      where: { userId: creatorUserId },
      select: { revenueSchemeKey: true },
    }),
    prisma.siteSetting.findUnique({
      where: { key: 'creator_revenue_policy' },
      select: { value: true },
    }),
  ])

  if (!profile?.revenueSchemeKey || !setting?.value) {
    return false
  }

  const parsed = revenuePolicySchema.safeParse(setting.value)

  if (!parsed.success) return false

  const policy = parsed.data

  if (
    policy.minCreatorSharePercent > policy.maxCreatorSharePercent
  ) {
    return false
  }

  return policy.schemes.some((scheme) =>
    scheme.key === profile.revenueSchemeKey &&
    scheme.active &&
    scheme.creatorSharePercent >= policy.minCreatorSharePercent &&
    scheme.creatorSharePercent <= policy.maxCreatorSharePercent
  )
}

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

  const active = user ? await isActiveUser(session.user.id) : false
  if (!user || user.isBanned || !active) return false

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

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  try {
    if (!(await authorized())) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const validated = updateSchema.parse(await req.json())

    const existingChapter = await prisma.chapter.findUnique({
      where: { id },
      include: {
        series: {
          include: {
            creator: {
              select: { userId: true },
            },
          },
        },
      },
    })

    if (!existingChapter) {
      return NextResponse.json(
        { success: false, message: 'Chapter tidak ditemukan' },
        { status: 404 }
      )
    }

    const willBePremium = validated.isPremium ?? existingChapter.isPremium
    const willBePublished = validated.isPublished ?? existingChapter.isPublished

    if (willBePremium && willBePublished) {
      const validScheme = await hasValidRevenueScheme(
        existingChapter.series.creator?.userId ?? null
      )

      if (!validScheme) {
        return NextResponse.json(
          {
            success: false,
            code: 'CREATOR_REVENUE_SCHEME_REQUIRED',
            message: 'Chapter Premium tidak dapat diterbitkan sebelum kreator memilih skema pendapatan yang aktif.',
          },
          { status: 409 }
        )
      }
    }

    const chapter = await prisma.chapter.update({
      where: { id },
      data: validated,
    })

    return NextResponse.json({ success: true, data: chapter })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Input tidak valid' },
        { status: 400 }
      )
    }

    console.error('ADMIN CHAPTER UPDATE ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal memperbarui chapter' },
      { status: 500 }
    )
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  try {
    if (!(await authorized())) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id },
      include: { images: { select: { storageKey: true } } },
    })

    if (!chapter) {
      return NextResponse.json(
        { success: false, message: 'Chapter tidak ditemukan' },
        { status: 404 }
      )
    }

    // Pertahankan riwayat akses Premium dan pendapatan kreator.
    const [entitlementCount, earningCount] = await Promise.all([
      prisma.chapterEntitlement.count({ where: { chapterId: id } }),
      prisma.creatorEarning.count({ where: { chapterId: id } }),
    ])

    if (entitlementCount > 0 || earningCount > 0) {
      return NextResponse.json(
        {
          success: false,
          code: 'CHAPTER_HAS_FINANCIAL_HISTORY',
          message: 'Chapter ini memiliki riwayat pembelian atau akses Premium. Nonaktifkan publikasinya agar riwayat pembaca dan transaksi tetap aman.',
        },
        { status: 409 }
      )
    }

    // Hapus record chapter dahulu. Relasi ChapterImage memakai onDelete: Cascade.
    await prisma.chapter.delete({ where: { id } })

    // Bersihkan objek di storage setelah database berhasil dihapus.
    const keys = chapter.images.map(image => image.storageKey).filter(Boolean)

    if (keys.length) {
      try {
        const storage = getStorageProvider()
        const results = await Promise.allSettled(
          keys.map(key => storage.delete(key))
        )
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

    return NextResponse.json({
      success: true,
      message: 'Chapter dan halaman berhasil dihapus',
    })
  } catch (error) {
    console.error('ADMIN CHAPTER DELETE ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal menghapus chapter' },
      { status: 500 }
    )
  }
}
    
