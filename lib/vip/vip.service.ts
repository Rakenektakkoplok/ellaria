import { prisma } from '@/lib/db/prisma'
import { addDays } from 'date-fns'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'
import type { Prisma, PrismaClient } from '@prisma/client'

export class VIPService {
  static async getActiveVIP(userId: string, db: PrismaClient | Prisma.TransactionClient = prisma) {
    return await db.userVIP.findFirst({
      where: {
        userId,
        expiresAt: { gt: new Date() },
      },
      include: { plan: true },
    })
  }

  static async isVIP(userId: string, db: PrismaClient | Prisma.TransactionClient = prisma): Promise<boolean> {
    const vip = await this.getActiveVIP(userId, db)
    return !!vip
  }

  static async grantVIP(
    userId: string,
    planId: string,
    grantedBy?: string,
    db: PrismaClient = prisma
  ) {
    const shouldNotify = await shouldSendNotification(userId, 'VIP_ACTIVATED', new Date(), db)
    return db.$transaction(async (tx) => {
      const [user, plan] = await Promise.all([
        tx.user.findUnique({
          where: { id: userId },
          select: { id: true, isBanned: true },
        }),
        tx.vIPPlan.findUnique({
          where: { id: planId },
          select: { id: true, name: true, days: true, isActive: true },
        }),
      ])

      if (!user || user.isBanned) throw new Error('VIP_TARGET_UNAVAILABLE')
      if (!plan || !plan.isActive || !Number.isSafeInteger(plan.days) || plan.days <= 0) {
        throw new Error('VIP_PLAN_UNAVAILABLE')
      }

      if (grantedBy) {
        const actor = await tx.user.findUnique({
          where: { id: grantedBy },
          select: { isBanned: true, role: true, userRoles: { select: { role: true } } },
        })
        const allowed = Boolean(
          actor &&
          !actor.isBanned &&
          (actor.role === 'FOUNDER' ||
            actor.role === 'ADMIN' ||
            actor.userRoles.some((item) => item.role === 'FOUNDER' || item.role === 'ADMIN'))
        )
        if (!allowed) throw new Error('VIP_GRANT_ACCESS_REVOKED')
      }

      const now = new Date()
      const existing = await tx.userVIP.findUnique({ where: { userId } })
      const isCurrentlyActive = Boolean(existing && existing.expiresAt > now)
      const startedAt = isCurrentlyActive ? existing!.startedAt : now
      const expiresAt = addDays(isCurrentlyActive ? existing!.expiresAt : now, plan.days)

      const vip = await tx.userVIP.upsert({
        where: { userId },
        create: {
          userId,
          planId,
          startedAt,
          expiresAt,
          autoRenew: false,
        },
        update: {
          planId,
          startedAt,
          expiresAt,
          autoRenew: false,
        },
        include: { plan: true },
      })

      if (shouldNotify) await tx.notification.create({
        data: {
          userId,
          type: 'VIP_ACTIVATED',
          title: 'VIP Diaktifkan',
          message: `Anda telah mendapatkan VIP ${plan.name}`,
          data: {
            vipId: vip.id,
            planId: plan.id,
            expiresAt: expiresAt.toISOString(),
            ...(grantedBy ? { grantedBy } : {}),
          },
        },
      })

      return vip
    }, { isolationLevel: 'Serializable' })
  }

  static async getBenefits(userId: string, db: PrismaClient | Prisma.TransactionClient = prisma) {
    const vip = await this.getActiveVIP(userId, db)
    if (!vip) return null

    return {
      plan: vip.plan,
      startedAt: vip.startedAt,
      expiresAt: vip.expiresAt,
      daysRemaining: Math.ceil(
        (vip.expiresAt.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)
      ),
    }
  }

  static async expireVIP(userId: string, db: PrismaClient | Prisma.TransactionClient = prisma) {
    await db.userVIP.updateMany({
      where: {
        userId,
        expiresAt: { lte: new Date() },
      },
      data: { expiresAt: new Date() },
    })
  }
}
