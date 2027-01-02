import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

export async function PUT(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    const userId = session.user.id
    if (!(await isActiveUser(userId, db))) return NextResponse.json({ success: false, message: 'Akun tidak dapat mengubah kosmetik.' }, { status: 403 })
    let body: Record<string, unknown>
    try { body = await req.json() } catch { return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 }) }
    const bubbleId = body?.bubbleId === null ? null : typeof body?.bubbleId === 'string' ? body.bubbleId.trim() : undefined
    if (bubbleId === undefined || (bubbleId && bubbleId.length > 191)) return NextResponse.json({ success: false, message: 'Pilihan bubble tidak valid.' }, { status: 400 })
    if (bubbleId) {
      const owned = await db.userChatBubble.findUnique({ where: { userId_bubbleId: { userId, bubbleId } }, select: { id: true } })
      if (!owned) return NextResponse.json({ success: false, message: 'Bubble belum dimiliki.' }, { status: 403 })
    }
    await db.$transaction([
      db.userChatBubble.updateMany({ where: { userId, isActive: true }, data: { isActive: false } }),
      ...(bubbleId ? [db.userChatBubble.update({ where: { userId_bubbleId: { userId, bubbleId } }, data: { isActive: true } })] : []),
    ])
    return NextResponse.json({ success: true, message: bubbleId ? 'Chat bubble berhasil dipasang.' : 'Chat bubble dilepas.' }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('CHAT_BUBBLE_EQUIP:', error)
    return NextResponse.json({ success: false, message: 'Gagal mengubah chat bubble.' }, { status: 500 })
  }
  })
}
