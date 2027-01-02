import { WalletService } from '@/lib/coins/wallet.service'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'
import { isActiveUser } from '@/lib/users/is-active-user'
import type { PrismaClient } from '@prisma/client'

async function withMissionDatabase<T>(db: PrismaClient | undefined, operation: (client: PrismaClient) => Promise<T>): Promise<T> {
  if (db) return operation(db)
  const { withRuntimePrisma } = await import('@/lib/db/cloudflare')
  return withRuntimePrisma(operation)
}

export class MissionService {
  static async checkAndCompleteMissions(userId: string, db?: PrismaClient) {
    return withMissionDatabase(db, async (client) => {
    if (!(await isActiveUser(userId, client))) return
    const pendingMissions = await client.userMission.findMany({
      where: {
        userId,
        completed: false,
        mission: { isActive: true },
      },
      include: { mission: true },
    })

    for (const userMission of pendingMissions) {
      if (userMission.progress < userMission.mission.requirement) continue

      const { requirement, rewardCoins, rewardExp } = userMission.mission
      if (
        !Number.isSafeInteger(requirement) || requirement <= 0 ||
        !Number.isSafeInteger(rewardCoins) || rewardCoins < 0 ||
        !Number.isSafeInteger(rewardExp) || rewardExp < 0
      ) {
        console.error('Skipping mission with invalid reward configuration:', userMission.missionId)
        continue
      }

      const completedNow = await client.$transaction(async (tx) => {
        const account = await tx.user.findUnique({
          where: { id: userId },
          select: { isBanned: true },
        })
        if (!account || account.isBanned) return false

        const currentMission = await tx.mission.findUnique({
          where: { id: userMission.missionId },
          select: {
            title: true,
            isActive: true,
            requirement: true,
            rewardCoins: true,
            rewardExp: true,
            rewardItem: true,
            rewardFrame: true,
            rewardTitle: true,
            rewardBanner: true,
          },
        })
        if (
          !currentMission ||
          !currentMission.isActive ||
          !Number.isSafeInteger(currentMission.requirement) ||
          currentMission.requirement <= 0 ||
          !Number.isSafeInteger(currentMission.rewardCoins) ||
          currentMission.rewardCoins < 0 ||
          !Number.isSafeInteger(currentMission.rewardExp) ||
          currentMission.rewardExp < 0
        ) return false

        const updated = await tx.userMission.updateMany({
          where: {
            id: userMission.id,
            userId,
            completed: false,
            progress: { gte: currentMission.requirement },
          },
          data: {
            completed: true,
            completedAt: new Date(),
          },
        })

        if (updated.count !== 1) return false

        if (currentMission.rewardCoins > 0) {
          await WalletService.addCoinsInTransaction(
            tx,
            userId,
            currentMission.rewardCoins,
            'REWARD',
            userMission.id,
            `Mission: ${currentMission.title}`
          )
        }

        if (currentMission.rewardExp > 0) {
          await tx.user.update({
            where: { id: userId },
            data: { exp: { increment: currentMission.rewardExp } },
          })
        }

        if (currentMission.rewardItem) {
          await tx.userInventory.create({
            data: {
              userId,
              itemId: currentMission.rewardItem,
            },
          })
        }

        if (currentMission.rewardFrame) {
          await tx.userAvatarFrame.upsert({
            where: { userId_frameId: { userId, frameId: currentMission.rewardFrame } },
            create: { userId, frameId: currentMission.rewardFrame },
            update: {},
          })
        }
        if (currentMission.rewardTitle) {
          await tx.userTitle.upsert({
            where: { userId_titleId: { userId, titleId: currentMission.rewardTitle } },
            create: { userId, titleId: currentMission.rewardTitle },
            update: {},
          })
        }
        if (currentMission.rewardBanner) {
          await tx.userProfileBanner.upsert({
            where: { userId_bannerId: { userId, bannerId: currentMission.rewardBanner } },
            create: { userId, bannerId: currentMission.rewardBanner },
            update: {},
          })
        }

        return true
      })

      if (completedNow) {
        try {
          const canNotify = await shouldSendNotification(userId, 'MISSION_COMPLETED', new Date(), client)
          if (canNotify) {
            await client.notification.create({
              data: {
                userId,
                type: 'MISSION_COMPLETED',
                title: 'Misi Selesai',
                message: `Kamu menyelesaikan misi: ${userMission.mission.title}`,
                data: {
                  missionId: userMission.missionId,
                  userMissionId: userMission.id,
                },
              },
            })
          }
        } catch (notificationError) {
          console.error('Mission notification error:', notificationError)
        }
      }
    }
    })
  }

  static async updateProgress(userId: string, missionType: string, increment = 1, db?: PrismaClient) {
    return withMissionDatabase(db, async (client) => {
    if (!(await isActiveUser(userId, client))) return
    if (!userId || !missionType || !Number.isSafeInteger(increment) || increment <= 0) return

    const missions = await client.mission.findMany({
      where: { type: missionType, isActive: true },
      select: { id: true },
    })

    for (const mission of missions) {
      await client.userMission.upsert({
        where: {
          userId_missionId: { userId, missionId: mission.id },
        },
        update: {},
        create: { userId, missionId: mission.id, progress: 0 },
      })

      await client.userMission.updateMany({
        where: { userId, missionId: mission.id, completed: false },
        data: { progress: { increment } },
      })
    }

    await this.checkAndCompleteMissions(userId, client)
    })
  }
}
