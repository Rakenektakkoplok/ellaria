
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { isActiveUser } from '@/lib/users/is-active-user'

const policySchema = z.object({
  minCreatorSharePercent: z.number().min(0).max(100),
  maxCreatorSharePercent: z.number().min(0).max(100),
  schemes: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      creatorSharePercent: z.number().min(0).max(100),
      active: z.boolean(),
    })
  ),
})

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format permintaan tidak valid.' },
        { status: 400 }
      )
    }

    const parsedBody = z.object({
      chapterId: z.string().trim().min(1).max(191),
    }).safeParse(body)

    if (!parsedBody.success) {
      return NextResponse.json(
        { success: false, message: 'chapterId wajib diisi dan harus valid.' },
        { status: 400 }
      )
    }

    const chapterId = parsedBody.data.chapterId

    const userId = session.user.id

    if (!(await isActiveUser(userId, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat membuka chapter.' },
        { status: 403 }
      )
    }

    const chapter = await db.chapter.findUnique({
      where: { id: chapterId },
      include: {
        series: {
          include: {
            creator: {
              include: {
                user: {
                  select: { id: true },
                },
              },
            },
          },
        },
      },
    })

    if (!chapter || chapter.series.is18Plus) {
      return NextResponse.json(
        { success: false, message: 'Chapter tidak tersedia' },
        { status: 404 }
      )
    }

    if (!chapter.isPublished || !chapter.series.published) {
      return NextResponse.json(
        { success: false, message: 'Chapter atau karya belum diterbitkan.' },
        { status: 403 }
      )
    }

    const currentAccount = await db.user.findUnique({
      where: { id: userId },
      select: {
        isBanned: true,
        role: true,
        userRoles: { select: { role: true } },
      },
    })
    if (!currentAccount || currentAccount.isBanned) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat membuka chapter.' },
        { status: 403 }
      )
    }
    const roles = new Set([
      currentAccount.role,
      ...currentAccount.userRoles.map((item) => item.role),
    ])
    const isPrivileged = roles.has('ADMIN') || roles.has('FOUNDER')
    const isOwner =
      chapter.series.ownerId === userId ||
      chapter.series.creator?.user.id === userId

    if (isOwner || isPrivileged) {
      return NextResponse.json({
        success: true,
        message: 'Akses pengelola dikonfirmasi.',
        unlocked: true,
        alreadyUnlocked: true,
        privilegedAccess: true,
        cost: 0,
      })
    }

    const existingEntitlement =
      await db.chapterEntitlement.findUnique({
        where: {
          userId_chapterId: {
            userId,
            chapterId,
          },
        },
      })

    if (existingEntitlement) {
      return NextResponse.json({
        success: true,
        message: 'Chapter sudah terbuka',
        unlocked: true,
        alreadyUnlocked: true,
      })
    }

    const cost = Math.max(0, chapter.coinPrice)

    if ((!chapter.isPremium && !chapter.isLocked) || cost === 0) {
      const unlocked = await db.$transaction(async (tx) => {
        const account = await tx.user.findUnique({
          where: { id: userId },
          select: { isBanned: true },
        })
        if (!account || account.isBanned) return false

        const currentChapter = await tx.chapter.findUnique({
          where: { id: chapterId },
          select: {
            isPublished: true,
            isPremium: true,
            isLocked: true,
            coinPrice: true,
            series: { select: { published: true, is18Plus: true } },
          },
        })

        if (
          !currentChapter ||
          !currentChapter.isPublished ||
          !currentChapter.series.published ||
          currentChapter.series.is18Plus
        ) return false

        if (
          (currentChapter.isPremium || currentChapter.isLocked) &&
          currentChapter.coinPrice > 0
        ) return false

        await tx.chapterEntitlement.upsert({
          where: { userId_chapterId: { userId, chapterId } },
          create: { userId, chapterId },
          update: {},
        })
        return true
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

      if (!unlocked) {
        return NextResponse.json(
          { success: false, message: 'Status chapter berubah. Muat ulang sebelum mencoba lagi.' },
          { status: 409 }
        )
      }

      return NextResponse.json({
        success: true,
        message: 'Chapter berhasil dibuka',
        unlocked: true,
        cost: 0,
      })
    }

    const result = await db.$transaction(async (tx) => {
      const currentChapter = await tx.chapter.findUnique({
        where: { id: chapterId },
        select: {
          isPublished: true,
          isPremium: true,
          isLocked: true,
          coinPrice: true,
          series: { select: { published: true, is18Plus: true } },
        },
      })
      if (
        !currentChapter ||
        !currentChapter.isPublished ||
        !currentChapter.series.published ||
        currentChapter.series.is18Plus
      ) throw new Error('CHAPTER_UNAVAILABLE')
      if (
        currentChapter.isPremium !== chapter.isPremium ||
        currentChapter.isLocked !== chapter.isLocked ||
        currentChapter.coinPrice !== chapter.coinPrice
      ) throw new Error('CHAPTER_CHANGED')

      const account = await tx.user.findUnique({
        where: { id: userId },
        select: {
          isBanned: true,
          role: true,
          userRoles: { select: { role: true } },
        },
      })
      if (!account || account.isBanned) throw new Error('CHAPTER_UNLOCK_ACCESS_REVOKED')
      const transactionRoles = new Set([
        account.role,
        ...account.userRoles.map((item) => item.role),
      ])
      const currentIsUnlimited = transactionRoles.has('FOUNDER')

      const existing = await tx.chapterEntitlement.findUnique({
        where: {
          userId_chapterId: {
            userId,
            chapterId,
          },
        },
      })

      if (existing) {
        return {
          alreadyUnlocked: true,
          balance: undefined,
          creatorCoins: 0,
        }
      }

      if (currentIsUnlimited) {
        await tx.coinWallet.upsert({ where: { userId }, create: { userId, balance: 0 }, update: {} })
      } else {
        const walletUpdate = await tx.coinWallet.updateMany({
          where: { userId, balance: { gte: cost } },
          data: { balance: { decrement: cost } },
        })
        if (walletUpdate.count !== 1) {
          const currentWallet = await tx.coinWallet.findUnique({ where: { userId }, select: { balance: true } })
          throw new Error(`COIN_INSUFFICIENT:${currentWallet?.balance ?? 0}`)
        }
        await tx.user.update({ where: { id: userId }, data: { coins: { decrement: cost } } })
      }

      const wallet = await tx.coinWallet.findUnique({ where: { userId }, select: { balance: true } })
      if (!wallet) throw new Error('WALLET_NOT_FOUND')

      const coinTransaction = await tx.coinTransaction.create({
        data: {
          userId,
          type: 'PURCHASE',
          // Founder access is unlimited and must not create a negative
          // ledger entry for Coins that were never deducted.
          amount: currentIsUnlimited ? 0 : -cost,
          balance: wallet.balance,
          description: `${currentIsUnlimited ? 'Founder unlimited · ' : ''}Unlock chapter ${chapter.chapterNumber} - ${chapter.series.title}`,
          referenceId: chapter.id,
        },
      })

      await tx.chapterEntitlement.create({
        data: {
          userId,
          chapterId,
        },
      })

      let creatorCoins = 0

      const creatorProfile = chapter.series.creator

      // Founder unlocks use unlimited virtual Coins and do not represent
      // a paid purchase, so they must not create payable Creator earnings.
      if (
        !currentIsUnlimited &&
        creatorProfile &&
        creatorProfile.user.id !== userId &&
        creatorProfile.revenueSchemeKey
      ) {
        const setting = await tx.siteSetting.findUnique({
          where: { key: 'creator_revenue_policy' },
          select: { value: true },
        })

        if (!setting) {
          throw new Error('CREATOR_REVENUE_SCHEME_INVALID')
        }

        const parsedPolicy = policySchema.safeParse(setting.value)

        if (!parsedPolicy.success) {
          throw new Error('CREATOR_REVENUE_SCHEME_INVALID')
        }

        const policy = parsedPolicy.data

        if (
          policy.minCreatorSharePercent >
          policy.maxCreatorSharePercent
        ) {
          throw new Error('CREATOR_REVENUE_SCHEME_INVALID')
        }

        const scheme = policy.schemes.find(
          (item) =>
            item.active &&
            item.key === creatorProfile.revenueSchemeKey &&
            item.creatorSharePercent >=
              policy.minCreatorSharePercent &&
            item.creatorSharePercent <=
              policy.maxCreatorSharePercent
        )

        if (!scheme) {
          throw new Error('CREATOR_REVENUE_SCHEME_INVALID')
        }

        creatorCoins = Math.floor(
          (cost * scheme.creatorSharePercent) / 100
        )

        const platformCoins = cost - creatorCoins

        await tx.creatorEarning.create({
          data: {
            creatorProfileId: creatorProfile.id,
            buyerId: userId,
            chapterId: chapter.id,
            seriesId: chapter.seriesId,
            sourceTransactionId: coinTransaction.id,
            grossCoins: cost,
            creatorCoins,
            platformCoins,
            creatorSharePercent: new Prisma.Decimal(
              scheme.creatorSharePercent
            ),
            status: 'AVAILABLE',
          },
        })
      }

      return {
        alreadyUnlocked: false,
        balance: wallet.balance,
        isUnlimited: currentIsUnlimited,
        creatorCoins,
      }
    })

    if (result.alreadyUnlocked) {
      return NextResponse.json({
        success: true,
        message: 'Chapter sudah terbuka',
        unlocked: true,
        alreadyUnlocked: true,
      })
    }

    return NextResponse.json({
      success: true,
      message: 'Chapter berhasil dibuka',
      unlocked: true,
      alreadyUnlocked: false,
      cost: result.isUnlimited ? 0 : cost,
      balance: result.balance,
      isUnlimited: result.isUnlimited,
      creatorCoins: result.creatorCoins,
    })
  } catch (error) {
    console.error('POST /api/chapters/unlock error:', error)

    if (error instanceof Error && error.message === 'CHAPTER_UNAVAILABLE') {
      return NextResponse.json(
        { success: false, message: 'Chapter tidak tersedia atau belum diterbitkan.' },
        { status: 404 }
      )
    }
    if (error instanceof Error && error.message === 'CHAPTER_CHANGED') {
      return NextResponse.json(
        { success: false, message: 'Harga atau status chapter berubah. Muat ulang sebelum mencoba lagi.' },
        { status: 409 }
      )
    }
    if (error instanceof Error && error.message === 'CHAPTER_UNLOCK_ACCESS_REVOKED') {
      return NextResponse.json(
        { success: false, message: 'Akun tidak lagi memiliki akses untuk membuka chapter.' },
        { status: 403 }
      )
    }

    if (
      error instanceof Error &&
      error.message.startsWith('COIN_INSUFFICIENT:')
    ) {
      const balance = Number(error.message.split(':')[1]) || 0

      return NextResponse.json(
        {
          success: false,
          message: 'Coin tidak cukup',
          balance,
        },
        { status: 402 }
      )
    }

    if (
      error instanceof Error &&
      error.message === 'CREATOR_REVENUE_SCHEME_INVALID'
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Skema pendapatan kreator tidak valid. Hubungi pengelola sebelum mencoba membuka chapter ini.',
        },
        { status: 409 }
      )
    }

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : 'Gagal membuka chapter',
      },
      { status: 500 }
    )
  }
  })
}
    
