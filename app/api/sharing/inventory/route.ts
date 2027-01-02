
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      )
    }

    const userId = session.user.id
    if (!(await isActiveUser(userId))) return NextResponse.json({ success: false, message: 'Akun tidak dapat mengakses inventaris.' }, { status: 403 })

    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        isBanned: true,
      },
    })

    if (!user || user.isBanned) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akun tidak dapat mengakses inventaris',
        },
        { status: 403 }
      )
    }

    const inventoryCopies = await db.userInventory.findMany({
      where: {
        userId,
        item: {
          isTransferable: true,
        },
      },
      orderBy: {
        acquiredAt: 'asc',
      },
      select: {
        id: true,
        itemId: true,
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
    })

    if (inventoryCopies.length === 0) {
      return NextResponse.json({
        success: true,
        items: [],
        totalItems: 0,
        totalAvailableCopies: 0,
      })
    }

    const copyIds = inventoryCopies.map((copy) => copy.id)

    const reservations = await db.sharingDelivery.findMany({
      where: {
        userInventoryId: {
          in: copyIds,
        },
        status: {
          in: ['READY_TO_SEND', 'SENT'],
        },
      },
      select: {
        userInventoryId: true,
      },
    })

    const reservedCopyIds = new Set(
      reservations
        .map((reservation) => reservation.userInventoryId)
        .filter((id): id is string => Boolean(id))
    )

    const groupedItems = new Map<
      string,
      {
        id: string
        name: string
        description: string | null
        type: string
        itemId: string | null
        value: string | null
        isTransferable: boolean
        ownedCopies: number
        availableCopies: number
      }
    >()

    for (const copy of inventoryCopies) {
      const item = copy.item

      if (!item.isTransferable) continue

      const existing = groupedItems.get(item.id)

      if (existing) {
        existing.ownedCopies += 1

        if (!reservedCopyIds.has(copy.id)) {
          existing.availableCopies += 1
        }

        continue
      }

      groupedItems.set(item.id, {
        id: item.id,
        name: item.name,
        description: item.description,
        type: item.type,
        itemId: item.itemId,
        value: item.value,
        isTransferable: item.isTransferable,
        ownedCopies: 1,
        availableCopies: reservedCopyIds.has(copy.id) ? 0 : 1,
      })
    }

    const items = Array.from(groupedItems.values())
      .filter((item) => item.availableCopies > 0)
      .sort((a, b) => a.name.localeCompare(b.name))

    const totalAvailableCopies = items.reduce(
      (total, item) => total + item.availableCopies,
      0
    )

    return NextResponse.json({
      success: true,
      items,
      totalItems: items.length,
      totalAvailableCopies,
    })
  } catch (error) {
    console.error('GET SHARING INVENTORY ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil inventaris Sharing',
      },
      { status: 500 }
    )
  }
  })
}
    
