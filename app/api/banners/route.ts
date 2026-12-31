import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const banners = await prisma.banner.findMany({
      where: {
        isActive: true,
      },
      orderBy: [
        {
          isPinned: 'desc',
        },
        {
          order: 'asc',
        },
        {
          createdAt: 'desc',
        },
      ],
      take: 10,
    })

    return NextResponse.json({
      success: true,
      data: banners,
    })
  } catch (error) {
    console.error('Failed to fetch active banners:', error)
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal memuat banner.',
      },
      { status: 500 }
    )
  }
}
