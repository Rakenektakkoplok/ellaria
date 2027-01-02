
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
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

async function hasValidRevenueScheme(creatorUserId: string | null, db: import('@prisma/client').PrismaClient) {
  if (!creatorUserId) return false

  const [profile, setting] = await Promise.all([
    db.creatorProfile.findUnique({
      where: { userId: creatorUserId },
      select: { revenueSchemeKey: true },
    }),
    db.siteSetting.findUnique({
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

async function authorized(db: import('@prisma/client').PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) return false

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      isBanned: true,
      role: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = user ? await isActiveUser(session.user.id, db) : false
  if (!user || user.isBanned || !active) return false

  const roles = new Set<Role>([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])

  return (
    roles.has(Role.ADMIN) ||
    roles.has(Role.FOUNDER)
  )
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withRuntimePrisma(async (db) => {
  const { id } = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    }

    const validated = updateSchema.parse(await req.json())
    const actor = await db.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
    })
    const actorRoles = new Set<Role>([
      ...(actor ? [actor.role] : []),
      ...(actor?.userRoles.map((item) => item.role) ?? []),
    ])
    if (!actor || actor.isBanned || (!actorRoles.has(Role.ADMIN) && !actorRoles.has(Role.FOUNDER))) {
      return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    const actorIsFounder = actorRoles.has(Role.FOUNDER)

    const existingChapter = await db.chapter.findUnique({
      where: { id },
      include: {
        series: {
          include: {
            creator: { select: { userId: true, user: { select: { role: true, userRoles: { select: { role: true } } } } } },
            owner: { select: { role: true, userRoles: { select: { role: true } } } },
          },
        },
      },
    })
    if (!existingChapter) {
      return NextResponse.json({ success: false, message: 'Chapter tidak ditemukan.' }, { status: 404 })
    }

    const ownerRoles = new Set<Role>([
      ...(existingChapter.series.owner ? [existingChapter.series.owner.role] : []),
      ...(existingChapter.series.owner?.userRoles.map((item) => item.role) ?? []),
      ...(existingChapter.series.creator?.user ? [existingChapter.series.creator.user.role] : []),
      ...(existingChapter.series.creator?.user?.userRoles.map((item) => item.role) ?? []),
    ])
    if (ownerRoles.has(Role.FOUNDER) && !actorIsFounder) {
      return NextResponse.json({ success: false, message: 'Karya milik Founder hanya dapat dikelola Founder.' }, { status: 403 })
    }

    const willBePremium = validated.isPremium ?? existingChapter.isPremium
    const willBePublished = validated.isPublished ?? existingChapter.isPublished
    if (willBePremium && willBePublished) {
      const validScheme = await hasValidRevenueScheme(existingChapter.series.creator?.userId ?? null, db)
      if (!validScheme) {
        return NextResponse.json({
          success: false,
          code: 'CREATOR_REVENUE_SCHEME_REQUIRED',
          message: 'Chapter Premium tidak dapat diterbitkan sebelum kreator memilih skema pendapatan yang aktif.',
        }, { status: 409 })
      }
    }

    const chapter = await db.$transaction(async (tx) => {
      const currentActor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
      })
      const currentRoles = new Set<Role>([
        ...(currentActor ? [currentActor.role] : []),
        ...(currentActor?.userRoles.map((item) => item.role) ?? []),
      ])
      const stillFounder = Boolean(currentActor && !currentActor.isBanned && currentRoles.has(Role.FOUNDER))
      const stillAdmin = Boolean(currentActor && !currentActor.isBanned && currentRoles.has(Role.ADMIN))
      if (!stillFounder && !stillAdmin) throw new Error('ADMIN_ACCESS_REVOKED')

      const currentChapter = await tx.chapter.findUnique({
        where: { id },
        select: {
          id: true,
          series: {
            select: {
              owner: { select: { role: true, userRoles: { select: { role: true } } } },
              creator: { select: { user: { select: { role: true, userRoles: { select: { role: true } } } } } },
            },
          },
        },
      })
      if (!currentChapter) throw new Error('CHAPTER_NOT_FOUND')
      const currentOwnerRoles = new Set<Role>([
        ...(currentChapter.series.owner ? [currentChapter.series.owner.role] : []),
        ...(currentChapter.series.owner?.userRoles.map((item) => item.role) ?? []),
        ...(currentChapter.series.creator?.user ? [currentChapter.series.creator.user.role] : []),
        ...(currentChapter.series.creator?.user?.userRoles.map((item) => item.role) ?? []),
      ])
      if (currentOwnerRoles.has(Role.FOUNDER) && !stillFounder) throw new Error('FOUNDER_CONTENT_PROTECTED')

      const updated = await tx.chapter.update({ where: { id }, data: validated })
      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          action: 'CHAPTER_UPDATED',
          targetId: id,
          targetType: 'CHAPTER',
          details: {
            seriesId: existingChapter.seriesId,
            previous: {
              chapterNumber: existingChapter.chapterNumber,
              title: existingChapter.title,
              isPremium: existingChapter.isPremium,
              isLocked: existingChapter.isLocked,
              isPublished: existingChapter.isPublished,
            },
            changes: validated,
          },
        },
      })
      return updated
    }, { isolationLevel: 'Serializable' })

    return NextResponse.json({ success: true, data: chapter })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, message: 'Input tidak valid.' }, { status: 400 })
    }
    if (error instanceof Error && error.message === 'CHAPTER_NOT_FOUND') {
      return NextResponse.json({ success: false, message: 'Chapter tidak ditemukan.' }, { status: 404 })
    }
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Izin Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'FOUNDER_CONTENT_PROTECTED') {
      return NextResponse.json({ success: false, message: 'Karya milik Founder hanya dapat dikelola Founder.' }, { status: 403 })
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return NextResponse.json({ success: false, message: 'Data chapter berubah bersamaan. Muat ulang lalu coba lagi.' }, { status: 409 })
    }
    console.error('ADMIN CHAPTER UPDATE ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memperbarui chapter.' }, { status: 500 })
  }
  })
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withRuntimePrisma(async (db) => {
  const { id } = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    }

    const deletion = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
      })
      const actorRoles = new Set<Role>([
        ...(actor ? [actor.role] : []),
        ...(actor?.userRoles.map((item) => item.role) ?? []),
      ])
      const actorIsFounder = Boolean(actor && !actor.isBanned && actorRoles.has(Role.FOUNDER))
      const actorIsAdmin = Boolean(actor && !actor.isBanned && actorRoles.has(Role.ADMIN))
      if (!actorIsFounder && !actorIsAdmin) throw new Error('ADMIN_ACCESS_REVOKED')

      const chapter = await tx.chapter.findUnique({
        where: { id },
        include: {
          images: { select: { storageKey: true } },
          series: {
            select: {
              title: true,
              owner: {
                select: { role: true, userRoles: { select: { role: true } } },
              },
              creator: {
                select: { user: { select: { role: true, userRoles: { select: { role: true } } } } },
              },
            },
          },
        },
      })
      if (!chapter) throw new Error('CHAPTER_NOT_FOUND')

      const ownerRoles = new Set<Role>([
        ...(chapter.series.owner ? [chapter.series.owner.role] : []),
        ...(chapter.series.owner?.userRoles.map((item) => item.role) ?? []),
        ...(chapter.series.creator?.user ? [chapter.series.creator.user.role] : []),
        ...(chapter.series.creator?.user?.userRoles.map((item) => item.role) ?? []),
      ])
      if (ownerRoles.has(Role.FOUNDER) && !actorIsFounder) {
        throw new Error('FOUNDER_CONTENT_PROTECTED')
      }

      const [entitlementCount, earningCount] = await Promise.all([
        tx.chapterEntitlement.count({ where: { chapterId: id } }),
        tx.creatorEarning.count({ where: { chapterId: id } }),
      ])
      if (entitlementCount > 0 || earningCount > 0) throw new Error('CHAPTER_HAS_FINANCIAL_HISTORY')

      const keys = Array.from(new Set(chapter.images.map((image) => image.storageKey).filter(Boolean)))
      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          action: 'CHAPTER_DELETED',
          targetId: chapter.id,
          targetType: 'CHAPTER',
          details: {
            title: chapter.title,
            chapterNumber: chapter.chapterNumber,
            seriesTitle: chapter.series.title,
            pageCount: keys.length,
          },
        },
      })
      await tx.chapter.delete({ where: { id } })

      const unreferencedKeys: string[] = []
      for (const key of keys) {
        const remaining = await tx.chapterImage.findFirst({
          where: { storageKey: key },
          select: { id: true },
        })
        if (!remaining) unreferencedKeys.push(key)
      }

      return { keys: unreferencedKeys }
    }, { isolationLevel: 'Serializable' })

    let warning: string | null = null
    if (deletion.keys.length) {
      try {
        const storage = getStorageProvider()
        const results = await Promise.allSettled(deletion.keys.map((key) => storage.delete(key)))
        const failed = results.filter((result) => result.status === 'rejected').length
        if (failed) warning = `${failed} file gambar belum berhasil dibersihkan dari storage.`
      } catch (error) {
        console.error('CHAPTER STORAGE CLEANUP ERROR:', error)
        warning = 'Chapter sudah dihapus, tetapi sebagian file mungkin masih tersimpan di storage.'
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Chapter dan halaman berhasil dihapus.',
      warning,
    })
  } catch (error) {
    const code = error instanceof Error ? error.message : ''
    if (code === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Izin Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    if (code === 'CHAPTER_NOT_FOUND') {
      return NextResponse.json({ success: false, message: 'Chapter tidak ditemukan.' }, { status: 404 })
    }
    if (code === 'FOUNDER_CONTENT_PROTECTED') {
      return NextResponse.json({ success: false, message: 'Karya milik Founder hanya dapat dikelola Founder.' }, { status: 403 })
    }
    if (code === 'CHAPTER_HAS_FINANCIAL_HISTORY') {
      return NextResponse.json({
        success: false,
        code: 'CHAPTER_HAS_FINANCIAL_HISTORY',
        message: 'Chapter ini memiliki riwayat pembelian atau akses Premium. Nonaktifkan publikasinya agar riwayat pembaca dan transaksi tetap aman.',
      }, { status: 409 })
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return NextResponse.json({ success: false, message: 'Data chapter berubah bersamaan. Muat ulang lalu coba lagi.' }, { status: 409 })
    }
    console.error('ADMIN CHAPTER DELETE ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal menghapus chapter.' }, { status: 500 })
  }
  })
}
