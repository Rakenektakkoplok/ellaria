import { prisma } from '@/lib/db/prisma'
import { WalletService } from '@/lib/coins/wallet.service'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'
import { isActiveUser } from '@/lib/users/is-active-user'

export class MissionService {
  static async checkAndCompleteMissions(userId: string) {
    if (!(await isActiveUser(userId))) return
    const pendingMissions = await prisma.userMission.findMany({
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

      const completedNow = await prisma.$transaction(async (tx) => {
        const updated = await tx.userMission.updateMany({
          where: {
            id: userMission.id,
            userId,
            completed: false,
            progress: { gte: userMission.mission.requirement },
          },
          data: {
            completed: true,
            completedAt: new Date(),
          },
        })

        if (updated.count !== 1) return false

        if (userMission.mission.rewardCoins > 0) {
          await WalletService.addCoinsInTransaction(
            tx,
            userId,
            userMission.mission.rewardCoins,
            'REWARD',
            userMission.id,
            `Mission: ${userMission.mission.title}`
          )
        }

        if (userMission.mission.rewardExp > 0) {
          await tx.user.update({
            where: { id: userId },
            data: { exp: { increment: userMission.mission.rewardExp } },
          })
        }

        if (userMission.mission.rewardItem) {
          await tx.userInventory.create({
            data: {
              userId,
              itemId: userMission.mission.rewardItem,
            },
          })
        }

        if (userMission.mission.rewardFrame) {
          await tx.userAvatarFrame.upsert({
            where: { userId_frameId: { userId, frameId: userMission.mission.rewardFrame } },
            create: { userId, frameId: userMission.mission.rewardFrame },
            update: {},
          })
        }
        if (userMission.mission.rewardTitle) {
          await tx.userTitle.upsert({
            where: { userId_titleId: { userId, titleId: userMission.mission.rewardTitle } },
            create: { userId, titleId: userMission.mission.rewardTitle },
            update: {},
          })
        }
        if (userMission.mission.rewardBanner) {
          await tx.userProfileBanner.upsert({
            where: { userId_bannerId: { userId, bannerId: userMission.mission.rewardBanner } },
            create: { userId, bannerId: userMission.mission.rewardBanner },
            update: {},
          })
        }

        return true
      })

      if (completedNow) {
        try {
          const canNotify = await shouldSendNotification(userId, 'MISSION_COMPLETED')
          if (canNotify) {
            await prisma.notification.create({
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
  }

  static async updateProgress(userId: string, missionType: string, increment = 1) {
    if (!(await isActiveUser(userId))) return
    if (!userId || !missionType || !Number.isSafeInteger(increment) || increment <= 0) return

    const missions = await prisma.mission.findMany({
      where: { type: missionType, isActive: true },
      select: { id: true },
    })

    for (const mission of missions) {
      await prisma.userMission.upsert({
        where: {
          userId_missionId: { userId, missionId: mission.id },
        },
        update: {},
        create: { userId, missionId: mission.id, progress: 0 },
      })

      await prisma.userMission.updateMany({
        where: { userId, missionId: mission.id, completed: false },
        data: { progress: { increment } },
      })
    }

    await this.checkAndCompleteMissions(userId)
  }
}
