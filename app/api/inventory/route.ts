import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { getCoinBalance } from '@/lib/coins/wallet.service'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    const userId = session.user.id

    if (!(await isActiveUser(userId))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat mengakses inventory.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    const [items, frames, titles, banners, bannerEffects, chatBubbles, balance] = await Promise.all([
      db.userInventory.findMany({
        where: { userId },
        select: {
          id: true,
          isActive: true,
          acquiredAt: true,
          item: {
            select: {
              id: true,
              name: true,
              description: true,
              type: true,
              itemId: true,
              value: true,
              isTransferable: true,
            },
          },
        },
        orderBy: { acquiredAt: 'desc' },
        take: 100,
      }),
      db.userAvatarFrame.findMany({
        where: { userId },
        select: {
          id: true,
          frameId: true,
          isActive: true,
          awardedAt: true,
          frame: {
            select: {
              id: true,
              name: true,
              image: true,
              description: true,
              category: true,
            },
          },
        },
        orderBy: { awardedAt: 'desc' },
        take: 100,
      }),
      db.userTitle.findMany({
        where: { userId },
        select: {
          id: true,
          titleId: true,
          isActive: true,
          awardedAt: true,
          title: {
            select: {
              id: true,
              name: true,
              description: true,
              color: true,
            },
          },
        },
        orderBy: { awardedAt: 'desc' },
        take: 100,
      }),
      db.userProfileBanner.findMany({
        where: { userId },
        select: { id: true, bannerId: true, isActive: true, awardedAt: true, banner: { select: { id: true, name: true, image: true, description: true } } },
        orderBy: { awardedAt: 'desc' }, take: 100,
      }),
      db.userBannerEffect.findMany({ where: { userId }, select: { id: true, effectId: true, isActive: true, awardedAt: true, effect: { select: { id: true, name: true, description: true, style: true } } }, orderBy: { awardedAt: 'desc' }, take: 100 }),
      db.userChatBubble.findMany({ where: { userId }, select: { id: true, bubbleId: true, isActive: true, awardedAt: true, bubble: { select: { id: true, name: true, description: true, style: true } } }, orderBy: { awardedAt: 'desc' }, take: 100 }),
      getCoinBalance(userId),
    ])
    return NextResponse.json(
      {
        success: true,
        data: { items, frames, titles, banners, bannerEffects, chatBubbles, balance },
      },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  } catch (error) {
    console.error('GET INVENTORY ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal memuat inventory.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  })
}
