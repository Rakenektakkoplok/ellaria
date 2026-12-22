import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { MissionService } from '@/lib/missions/mission.service'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    await MissionService.checkAndCompleteMissions(session.user.id)

    const url = new URL(req.url)
    const requestedType = url.searchParams.get('type')
    const type = requestedType?.trim().slice(0, 40)

    const missions = await prisma.mission.findMany({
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

    return NextResponse.json(
      { success: true, data: missions },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    )
  } catch (error) {
    console.error('GET /api/missions error:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal memuat misi' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
