import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'

export const dynamic = 'force-dynamic'

async function founder() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return { ok: false as const, status: 401, message: 'Silakan login.' }
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
  })
  if (!user || user.isBanned) return { ok: false as const, status: 403, message: 'Akses ditolak.' }
  const roles = new Set([user.role, ...user.userRoles.map((entry) => entry.role)])
  if (!roles.has('FOUNDER')) return { ok: false as const, status: 403, message: 'Khusus Founder.' }
  return { ok: true as const, userId: session.user.id }
}

const schema = z.object({
  kind: z.enum(['frame', 'title']),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).nullable().optional(),
  category: z.string().trim().min(2).max(40).optional(),
  color: z.string().trim().max(32).nullable().optional(),
  image: z.string().url().max(2048).nullable().optional(),
  price: z.number().int().min(0).max(100000000),
  isAvailable: z.boolean(),
})

function fail(message: string, status = 400) {
  return NextResponse.json({ success: false, message }, { status })
}

export async function GET() {
  try {
    const auth = await founder()
    if (!auth.ok) return fail(auth.message, auth.status)
    const [frames, titles] = await Promise.all([
      prisma.avatarFrame.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.title.findMany({ orderBy: { createdAt: 'desc' } }),
    ])
    return NextResponse.json({ success: true, data: { frames, titles } }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('FOUNDER_COSMETICS_GET:', error)
    return fail('Gagal memuat katalog kosmetik.', 500)
  }
}

export async function POST(req: Request) {
  try {
    const auth = await founder()
    if (!auth.ok) return fail(auth.message, auth.status)
    const parsed = schema.safeParse(await req.json())
    if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Data kosmetik tidak valid.')
    const data = parsed.data
    const created = data.kind === 'frame'
      ? await prisma.avatarFrame.create({ data: {
          name: data.name, description: data.description || null,
          category: data.category || 'GENERAL', image: data.image || null, price: data.price, isAvailable: data.isAvailable,
        } })
      : await prisma.title.create({ data: {
          name: data.name, description: data.description || null,
          color: data.color || null, price: data.price, isAvailable: data.isAvailable,
        } })
    await prisma.auditLog.create({ data: {
      userId: auth.userId, action: 'COSMETIC_CREATED',
      targetType: data.kind === 'frame' ? 'AVATAR_FRAME' : 'TITLE',
      targetId: created.id,
      details: { name: data.name, price: data.price, isAvailable: data.isAvailable },
    } })
    return NextResponse.json({ success: true, data: created, message: 'Kosmetik berhasil dibuat.' }, { status: 201 })
  } catch (error) {
    console.error('FOUNDER_COSMETICS_POST:', error)
    return fail('Gagal membuat kosmetik.', 500)
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await founder()
    if (!auth.ok) return fail(auth.message, auth.status)
    const body = await req.json()
    const id = z.string().min(1).safeParse(body?.id)
    const parsed = schema.safeParse(body?.data)
    if (!id.success || !parsed.success) return fail('Data perubahan kosmetik tidak valid.')
    const data = parsed.data
    const updated = data.kind === 'frame'
      ? await prisma.avatarFrame.update({ where: { id: id.data }, data: {
          name: data.name, description: data.description || null,
          category: data.category || 'GENERAL', image: data.image || null, price: data.price, isAvailable: data.isAvailable,
        } })
      : await prisma.title.update({ where: { id: id.data }, data: {
          name: data.name, description: data.description || null,
          color: data.color || null, price: data.price, isAvailable: data.isAvailable,
        } })
    await prisma.auditLog.create({ data: {
      userId: auth.userId, action: 'COSMETIC_UPDATED',
      targetType: data.kind === 'frame' ? 'AVATAR_FRAME' : 'TITLE',
      targetId: updated.id,
      details: { name: data.name, price: data.price, isAvailable: data.isAvailable },
    } })
    return NextResponse.json({ success: true, data: updated, message: 'Kosmetik berhasil diperbarui.' })
  } catch (error) {
    console.error('FOUNDER_COSMETICS_PATCH:', error)
    return fail('Gagal memperbarui kosmetik.', 500)
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await founder()
    if (!auth.ok) return fail(auth.message, auth.status)
    const body = await req.json()
    const parsed = z.object({
      kind: z.enum(['frame', 'title']),
      id: z.string().min(1).max(191),
    }).safeParse(body)
    if (!parsed.success) return fail('Item kosmetik tidak valid.')
    const { kind, id } = parsed.data

    // Keep ownership and purchase history intact: archive instead of hard-delete.
    const updated = kind === 'frame'
      ? await prisma.avatarFrame.update({
          where: { id },
          data: { isAvailable: false },
          select: { id: true, name: true },
        })
      : await prisma.title.update({
          where: { id },
          data: { isAvailable: false },
          select: { id: true, name: true },
        })

    await prisma.auditLog.create({
      data: {
        userId: auth.userId,
        action: 'COSMETIC_ARCHIVED',
        targetType: kind === 'frame' ? 'AVATAR_FRAME' : 'TITLE',
        targetId: updated.id,
        details: { name: updated.name },
      },
    })

    return NextResponse.json({
      success: true,
      message: 'Kosmetik diarsipkan dari Shop. Item yang sudah dimiliki pengguna tetap tersimpan.',
    })
  } catch (error) {
    console.error('FOUNDER_COSMETICS_DELETE:', error)
    return fail('Gagal mengarsipkan kosmetik.', 500)
  }
}
