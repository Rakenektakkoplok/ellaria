import { prisma } from '@/lib/db/prisma'
import { addDays } from 'date-fns'

export class VIPService {
  static async getActiveVIP(userId: string) {
    return await prisma.userVIP.findFirst({
      where: {
        userId,
        expiresAt: { gt: new Date() },
      },
      include: { plan: true },
    })
  }

  static async isVIP(userId: string): Promise<boolean> {
    const vip = await this.getActiveVIP(userId)
    return !!vip
  }

  static async grantVIP(
    userId: string,
    planId: string,
    grantedBy?: string
  ) {
    const plan = await prisma.vIPPlan.findUnique({
      where: { id: planId },
    })

    if (!plan) {
      throw new Error('VIP plan tidak ditemukan')
    }

    const now = new Date()
    const existing = await prisma.userVIP.findUnique({ where: { userId } })
    const isCurrentlyActive = Boolean(existing && existing.expiresAt > now)
    const startedAt = isCurrentlyActive ? existing!.startedAt : now
    const expiresAt = addDays(
      isCurrentlyActive ? existing!.expiresAt : now,
      plan.days
    )

    return await prisma.$transaction(async (tx) => {
      // userId is unique: extend an active VIP or reactivate its existing row.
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

      await tx.notification.create({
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
    })
  }

  static async getBenefits(userId: string) {
    const vip = await this.getActiveVIP(userId)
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

  static async expireVIP(userId: string) {
    await prisma.userVIP.updateMany({
      where: {
        userId,
        expiresAt: { lte: new Date() },
      },
      data: { expiresAt: new Date() },
    })
  }
}
