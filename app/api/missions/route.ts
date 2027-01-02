import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { MissionService } from '@/lib/missions/mission.service'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengakses misi.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } })
    }

    await MissionService.checkAndCompleteMissions(session.user.id, db)

    const url = new URL(req.url)
    const requestedType = url.searchParams.get('type')
    const type = requestedType?.trim().slice(0, 40)

    const missions = await db.mission.findMany({
      where: {
        isActive: true,
        ...(type && type !== 'ALL' ? { type } : {}),
      },
      include: {
        userMissions: {
          where: { userId: session.user.id },
          select: {
            id: true,
            progress: true,
            completed: true,
            completedAt: true,
          },
        },
      },
      orderBy: [{ type: 'asc' }, { createdAt: 'desc' }],
      take: 100,
    })

    const itemIds = [...new Set(missions.map((mission) => mission.rewardItem).filter((id): id is string => Boolean(id)))]
    const frameIds = [...new Set(missions.map((mission) => mission.rewardFrame).filter((id): id is string => Boolean(id)))]
    const titleIds = [...new Set(missions.map((mission) => mission.rewardTitle).filter((id): id is string => Boolean(id)))]
    const bannerIds = [...new Set(missions.map((mission) => mission.rewardBanner).filter((id): id is string => Boolean(id)))]
    const [items, frames, titles, banners] = await Promise.all([
      db.inventoryItem.findMany({ where: { id: { in: itemIds } }, select: { id: true, name: true } }),
      db.avatarFrame.findMany({ where: { id: { in: frameIds } }, select: { id: true, name: true } }),
      db.title.findMany({ where: { id: { in: titleIds } }, select: { id: true, name: true } }),
      db.profileBanner.findMany({ where: { id: { in: bannerIds } }, select: { id: true, name: true } }),
    ])
    const itemNames = new Map(items.map((item) => [item.id, item.name]))
    const frameNames = new Map(frames.map((item) => [item.id, item.name]))
    const titleNames = new Map(titles.map((item) => [item.id, item.name]))
    const bannerNames = new Map(banners.map((item) => [item.id, item.name]))
    const data = missions.map((mission) => ({
      ...mission,
      rewardDetails: {
        item: mission.rewardItem ? itemNames.get(mission.rewardItem) ?? null : null,
        frame: mission.rewardFrame ? frameNames.get(mission.rewardFrame) ?? null : null,
        title: mission.rewardTitle ? titleNames.get(mission.rewardTitle) ?? null : null,
        banner: mission.rewardBanner ? bannerNames.get(mission.rewardBanner) ?? null : null,
      },
    }))

    return NextResponse.json(
      { success: true, data },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    )
  } catch (error) {
    console.error('GET /api/missions error:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal memuat misi' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  })
}
