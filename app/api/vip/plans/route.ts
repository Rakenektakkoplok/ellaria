import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

export const dynamic = 'force-dynamic'

export async function GET() {
  return withRuntimePrisma(async (db) => {
    try {
      const plans = await db.vIPPlan.findMany({
        where: { isActive: true },
        orderBy: { days: 'asc' },
      })

      return NextResponse.json({ success: true, data: plans })
    } catch (error) {
      console.error('GET /api/vip/plans:', error)
      return NextResponse.json(
        { success: false, message: 'Gagal mengambil paket VIP' },
        { status: 500 },
      )
    }
  })
}
