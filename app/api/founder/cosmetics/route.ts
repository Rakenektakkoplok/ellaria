import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

async function founder(db: import('@prisma/client').PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) return { ok: false as const, status: 401, message: 'Silakan login.' }
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
  })
  const active = user ? await isActiveUser(session.user.id, db) : false
  if (!user || user.isBanned || !active) return { ok: false as const, status: 403, message: 'Akses ditolak.' }
  const roles = new Set([user.role, ...user.userRoles.map((entry) => entry.role)])
  if (!roles.has('FOUNDER')) return { ok: false as const, status: 403, message: 'Khusus Founder.' }
  return { ok: true as const, userId: session.user.id }
}

const schema = z.object({
  kind: z.enum(['frame', 'title', 'banner', 'bannerEffect', 'chatBubble']),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).nullable().optional(),
  category: z.string().trim().min(2).max(40).optional(),
  color: z.string().trim().max(32).nullable().optional(),
  image: z.string().url().max(2048).nullable().optional(),
  style: z.enum(['aurora', 'shimmer', 'ice-flow', 'soft-glow', 'ice-glass', 'frost-line', 'silver-wave', 'midnight']).optional(),
  price: z.number().int().min(0).max(100000000),
  isAvailable: z.boolean(),
})

function isOwnedCosmeticImage(value: string): boolean {
  try {
    const url = new URL(value)
    const parts = url.pathname.split('/').filter(Boolean)
    return url.protocol === 'https:' &&
      url.hostname === 'res.cloudinary.com' &&
      !url.search &&
      !url.hash &&
      Boolean(process.env.CLOUDINARY_CLOUD_NAME) &&
      parts[0] === process.env.CLOUDINARY_CLOUD_NAME &&
      parts[1] === 'image' &&
      parts[2] === 'upload' &&
      parts.some((part, index) => part === 'ellaria' && parts[index + 1] === 'cosmetics')
  } catch {
    return false
  }
}

function fail(message: string, status = 400) {
  return NextResponse.json({ success: false, message }, { status })
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await founder(db)
    if (!auth.ok) return fail(auth.message, auth.status)
    const [frames, titles, banners, bannerEffects, chatBubbles] = await Promise.all([
      db.avatarFrame.findMany({ orderBy: { createdAt: 'desc' } }),
      db.title.findMany({ orderBy: { createdAt: 'desc' } }),
      db.profileBanner.findMany({ orderBy: { createdAt: 'desc' } }),
      db.bannerEffect.findMany({ orderBy: { createdAt: 'desc' } }),
      db.chatBubble.findMany({ orderBy: { createdAt: 'desc' } }),
    ])
    return NextResponse.json({ success: true, data: { frames, titles, banners, bannerEffects, chatBubbles } }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('FOUNDER_COSMETICS_GET:', error)
    return fail('Gagal memuat katalog kosmetik.', 500)
  }
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await founder(db)
    if (!auth.ok) return fail(auth.message, auth.status)
    const parsed = schema.safeParse(await req.json())
    if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Data kosmetik tidak valid.')
    const data = parsed.data
    if (data.kind === 'banner' && !data.image) return fail('Gambar banner wajib diunggah.')
    if (data.image && !isOwnedCosmeticImage(data.image)) return fail('Gambar kosmetik harus berasal dari upload resmi Ellaria.')
    if ((data.kind === 'bannerEffect' || data.kind === 'chatBubble') && !data.style) return fail('Pilih gaya kosmetik.')
    const created = await db.$transaction(async (tx) => {
  const actor = await tx.user.findUnique({
    where: { id: auth.userId },
    select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
  })
  const actorRoles = new Set([
    ...(actor ? [actor.role] : []),
    ...(actor?.userRoles.map((entry) => entry.role) ?? []),
  ])
  if (!actor || actor.isBanned || !actorRoles.has('FOUNDER')) throw new Error('FOUNDER_ACCESS_REVOKED')
const created = data.kind === 'chatBubble'
      ? await tx.chatBubble.create({ data: { name: data.name, description: data.description || null, style: data.style!, price: data.price, isAvailable: data.isAvailable } })
      : data.kind === 'bannerEffect'
      ? await tx.bannerEffect.create({ data: { name: data.name, description: data.description || null, style: data.style!, price: data.price, isAvailable: data.isAvailable } })
      : data.kind === 'frame'
      ? await tx.avatarFrame.create({ data: {
          name: data.name, description: data.description || null,
          category: data.category || 'GENERAL', image: data.image || null, price: data.price, isAvailable: data.isAvailable,
        } })
      : data.kind === 'title'
        ? await tx.title.create({ data: {
            name: data.name, description: data.description || null,
            color: data.color || null, price: data.price, isAvailable: data.isAvailable,
          } })
        : await tx.profileBanner.create({ data: {
            name: data.name, description: data.description || null,
            image: data.image!, price: data.price, isAvailable: data.isAvailable,
          } })
    await tx.auditLog.create({ data: {
      userId: auth.userId, action: 'COSMETIC_CREATED',
      targetType: data.kind === 'frame' ? 'AVATAR_FRAME' : data.kind === 'title' ? 'TITLE' : data.kind === 'bannerEffect' ? 'BANNER_EFFECT' : data.kind === 'chatBubble' ? 'CHAT_BUBBLE' : 'PROFILE_BANNER',
      targetId: created.id,
      details: { name: data.name, price: data.price, isAvailable: data.isAvailable },
    } })
    
  return created
})
    return NextResponse.json({ success: true, data: created, message: 'Kosmetik berhasil dibuat.' }, { status: 201 })
  } catch (error) {
    if (error instanceof Error && error.message === 'FOUNDER_ACCESS_REVOKED') return fail('Izin Founder sudah tidak tersedia.', 403)
    console.error('FOUNDER_COSMETICS_POST:', error)
    return fail('Gagal membuat kosmetik.', 500)
  }
  })
}

export async function PATCH(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await founder(db)
    if (!auth.ok) return fail(auth.message, auth.status)
    const body = await req.json()
    const id = z.string().min(1).safeParse(body?.id)
    const parsed = schema.safeParse(body?.data)
    if (!id.success || !parsed.success) return fail('Data perubahan kosmetik tidak valid.')
    const data = parsed.data
    if (data.kind === 'banner' && !data.image) return fail('Gambar banner wajib diunggah.')
    if (data.image && !isOwnedCosmeticImage(data.image)) return fail('Gambar kosmetik harus berasal dari upload resmi Ellaria.')
    if ((data.kind === 'bannerEffect' || data.kind === 'chatBubble') && !data.style) return fail(data.kind === 'chatBubble' ? 'Pilih gaya chat bubble.' : 'Pilih gaya efek banner.')
    const updated = await db.$transaction(async (tx) => {
  const actor = await tx.user.findUnique({
    where: { id: auth.userId },
    select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
  })
  const actorRoles = new Set([
    ...(actor ? [actor.role] : []),
    ...(actor?.userRoles.map((entry) => entry.role) ?? []),
  ])
  if (!actor || actor.isBanned || !actorRoles.has('FOUNDER')) throw new Error('FOUNDER_ACCESS_REVOKED')
const updated = data.kind === 'chatBubble'
      ? await tx.chatBubble.update({ where: { id: id.data }, data: { name: data.name, description: data.description || null, style: data.style!, price: data.price, isAvailable: data.isAvailable } })
      : data.kind === 'bannerEffect'
      ? await tx.bannerEffect.update({ where: { id: id.data }, data: { name: data.name, description: data.description || null, style: data.style!, price: data.price, isAvailable: data.isAvailable } })
      : data.kind === 'frame'
      ? await tx.avatarFrame.update({ where: { id: id.data }, data: {
          name: data.name, description: data.description || null,
          category: data.category || 'GENERAL', image: data.image || null, price: data.price, isAvailable: data.isAvailable,
        } })
      : data.kind === 'title'
        ? await tx.title.update({ where: { id: id.data }, data: {
            name: data.name, description: data.description || null,
            color: data.color || null, price: data.price, isAvailable: data.isAvailable,
          } })
        : await tx.profileBanner.update({ where: { id: id.data }, data: {
            name: data.name, description: data.description || null,
            image: data.image!, price: data.price, isAvailable: data.isAvailable,
          } })
    await tx.auditLog.create({ data: {
      userId: auth.userId, action: 'COSMETIC_UPDATED',
      targetType: data.kind === 'frame' ? 'AVATAR_FRAME' : data.kind === 'title' ? 'TITLE' : data.kind === 'bannerEffect' ? 'BANNER_EFFECT' : data.kind === 'chatBubble' ? 'CHAT_BUBBLE' : 'PROFILE_BANNER',
      targetId: updated.id,
      details: { name: data.name, price: data.price, isAvailable: data.isAvailable },
    } })
    
  return updated
})
    return NextResponse.json({ success: true, data: updated, message: 'Kosmetik berhasil diperbarui.' })
  } catch (error) {
    if (error instanceof Error && error.message === 'FOUNDER_ACCESS_REVOKED') return fail('Izin Founder sudah tidak tersedia.', 403)
    console.error('FOUNDER_COSMETICS_PATCH:', error)
    return fail('Gagal memperbarui kosmetik.', 500)
  }
  })
}

export async function DELETE(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await founder(db)
    if (!auth.ok) return fail(auth.message, auth.status)
    const body = await req.json()
    const parsed = z.object({
      kind: z.enum(['frame', 'title', 'banner', 'bannerEffect', 'chatBubble']),
      id: z.string().min(1).max(191),
    }).safeParse(body)
    if (!parsed.success) return fail('Item kosmetik tidak valid.')
    const { kind, id } = parsed.data

    // Keep ownership and purchase history intact: archive instead of hard-delete.
    const updated = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: auth.userId },
        select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
      })
      const actorRoles = new Set([
        ...(actor ? [actor.role] : []),
        ...(actor?.userRoles.map((entry) => entry.role) ?? []),
      ])
      if (!actor || actor.isBanned || !actorRoles.has('FOUNDER')) {
        throw new Error('FOUNDER_ACCESS_REVOKED')
      }

const updated = kind === 'chatBubble'
      ? await tx.chatBubble.update({ where: { id }, data: { isAvailable: false }, select: { id: true, name: true } })
      : kind === 'bannerEffect'
      ? await tx.bannerEffect.update({ where: { id }, data: { isAvailable: false }, select: { id: true, name: true } })
      : kind === 'frame'
      ? await tx.avatarFrame.update({
          where: { id },
          data: { isAvailable: false },
          select: { id: true, name: true },
        })
      : kind === 'title'
        ? await tx.title.update({
            where: { id }, data: { isAvailable: false }, select: { id: true, name: true },
          })
        : await tx.profileBanner.update({
            where: { id }, data: { isAvailable: false }, select: { id: true, name: true },
          })

    await tx.auditLog.create({
      data: {
        userId: auth.userId,
        action: 'COSMETIC_ARCHIVED',
        targetType: kind === 'frame' ? 'AVATAR_FRAME' : kind === 'title' ? 'TITLE' : kind === 'bannerEffect' ? 'BANNER_EFFECT' : kind === 'chatBubble' ? 'CHAT_BUBBLE' : 'PROFILE_BANNER',
        targetId: updated.id,
        details: { name: updated.name },
      },
    })

    
  return updated
})
    return NextResponse.json({
      success: true,
      message: 'Kosmetik diarsipkan dari Shop. Item yang sudah dimiliki pengguna tetap tersimpan.',
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'FOUNDER_ACCESS_REVOKED') return fail('Izin Founder sudah tidak tersedia.', 403)
    console.error('FOUNDER_COSMETICS_DELETE:', error)
    return fail('Gagal mengarsipkan kosmetik.', 500)
  }
  })
}
