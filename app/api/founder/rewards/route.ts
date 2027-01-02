import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

async function requireFounder(db: import('@prisma/client').PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) {
    return { ok: false as const, status: 401, message: 'Silakan login terlebih dahulu.' }
  }

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
  })

  const active = user ? await isActiveUser(session.user.id, db) : false
  if (!user || user.isBanned || !active) {
    return { ok: false as const, status: 403, message: 'Akses ditolak.' }
  }

  const roles = new Set([user.role, ...user.userRoles.map((entry) => entry.role)])
  if (!roles.has('FOUNDER')) {
    return { ok: false as const, status: 403, message: 'Panel ini hanya dapat diakses Founder.' }
  }

  return { ok: true as const, userId: session.user.id }
}

async function assertFounderInTransaction(tx: Prisma.TransactionClient, userId: string) {
  const actor = await tx.user.findUnique({
    where: { id: userId },
    select: { isBanned: true, role: true, userRoles: { select: { role: true } } },
  })
  const allowed = Boolean(
    actor &&
    !actor.isBanned &&
    (actor.role === 'FOUNDER' || actor.userRoles.some((item) => item.role === 'FOUNDER'))
  )
  if (!allowed) throw new Error('FOUNDER_ACCESS_REVOKED')
}

const missionSchema = z.object({
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().max(500).nullable().optional(),
  type: z.enum(['DAILY', 'WEEKLY', 'SPECIAL']),
  requirement: z.number().int().min(1).max(1000000),
  rewardCoins: z.number().int().min(0).max(100000000),
  rewardExp: z.number().int().min(0).max(100000000),
  rewardItem: z.string().trim().max(128).nullable().optional(),
  rewardFrame: z.string().trim().max(128).nullable().optional(),
  rewardTitle: z.string().trim().max(128).nullable().optional(),
  rewardBanner: z.string().trim().max(128).nullable().optional(),
  isActive: z.boolean(),
})

const inventoryItemSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).nullable().optional(),
  type: z.string().trim().min(2).max(40),
  itemId: z.string().trim().max(191).nullable().optional(),
  value: z.string().trim().max(500).nullable().optional(),
  price: z.number().int().min(0).max(100000000).default(0),
  isAvailable: z.boolean().default(false),
  isTransferable: z.boolean().default(false),
})

const dailyRewardSchema = z.object({
  day: z.number().int().min(1).max(7),
  coins: z.number().int().min(0).max(100000000),
  exp: z.number().int().min(0).max(100000000),
  item: z.string().trim().max(128).nullable().optional(),
  frame: z.string().trim().max(128).nullable().optional(),
  title: z.string().trim().max(128).nullable().optional(),
  banner: z.string().trim().max(128).nullable().optional(),
})

function fail(message: string, status = 400) {
  return NextResponse.json({ success: false, message }, { status })
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await requireFounder(db)
    if (!auth.ok) return fail(auth.message, auth.status)

    const [missions, dailyRewards, inventoryItems, avatarFrames, titles, profileBanners] = await Promise.all([
      db.mission.findMany({ orderBy: [{ type: 'asc' }, { createdAt: 'desc' }] }),
      db.dailyReward.findMany({ orderBy: [{ day: 'asc' }, { createdAt: 'asc' }] }),
      db.inventoryItem.findMany({ select: { id: true, name: true, description: true, type: true, price: true, isAvailable: true, isTransferable: true }, orderBy: { name: 'asc' }, take: 200 }),
      db.avatarFrame.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 200 }),
      db.title.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 200 }),
      db.profileBanner.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 200 }),
    ])

    return NextResponse.json(
      { success: true, data: { missions, dailyRewards, inventoryItems, avatarFrames, titles, profileBanners } },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    )
  } catch (error) {
    console.error('FOUNDER_REWARDS_GET_ERROR:', error)
    return fail('Gagal memuat pengaturan hadiah.', 500)
  }
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await requireFounder(db)
    if (!auth.ok) return fail(auth.message, auth.status)

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return fail('Format permintaan tidak valid.')
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return fail('Format permintaan tidak valid.')
    }
    const input = body as Record<string, unknown>
    if (input.kind === 'inventoryItem') {
      const parsed = inventoryItemSchema.safeParse(input.data)
      if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Data item tidak valid.')
      const data = parsed.data
      const item = await db.$transaction(async (tx) => {
        await assertFounderInTransaction(tx, auth.userId)
        const created = await tx.inventoryItem.create({ data: {
          name: data.name,
          description: data.description || null,
          type: data.type,
          itemId: data.itemId || null,
          value: data.value || null,
          price: data.price,
          isAvailable: data.isAvailable,
          isTransferable: data.isTransferable,
        } })
        await tx.auditLog.create({ data: {
          userId: auth.userId, action: 'INVENTORY_ITEM_CREATED', targetType: 'INVENTORY_ITEM', targetId: created.id,
          details: { name: created.name, type: created.type, price: created.price, isAvailable: created.isAvailable, isTransferable: created.isTransferable },
        } })
        return created
      })
      return NextResponse.json({ success: true, message: 'Item hadiah berhasil dibuat.', data: item }, { status: 201 })
    }
    if (input.kind === 'mission') {
      const parsed = missionSchema.safeParse(input.data)
      if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Data misi tidak valid.')

      const data = parsed.data
      if (data.rewardItem) {
        const item = await db.inventoryItem.findUnique({ where: { id: data.rewardItem }, select: { id: true } })
        if (!item) return fail('Item hadiah tidak ditemukan.')
      }
      const [frame, title, banner] = await Promise.all([
        data.rewardFrame ? db.avatarFrame.findUnique({ where: { id: data.rewardFrame }, select: { id: true } }) : null,
        data.rewardTitle ? db.title.findUnique({ where: { id: data.rewardTitle }, select: { id: true } }) : null,
        data.rewardBanner ? db.profileBanner.findUnique({ where: { id: data.rewardBanner }, select: { id: true } }) : null,
      ])
      if ((data.rewardFrame && !frame) || (data.rewardTitle && !title) || (data.rewardBanner && !banner)) return fail('Kosmetik hadiah tidak ditemukan.')

      const mission = await db.$transaction(async (tx) => {
        await assertFounderInTransaction(tx, auth.userId)
        const created = await tx.mission.create({
          data: {
            title: data.title,
            description: data.description || null,
            type: data.type,
            requirement: data.requirement,
            rewardCoins: data.rewardCoins,
            rewardExp: data.rewardExp,
            rewardItem: data.rewardItem || null,
            rewardFrame: data.rewardFrame || null,
            rewardTitle: data.rewardTitle || null,
            rewardBanner: data.rewardBanner || null,
            isActive: data.isActive,
          },
        })
        await tx.auditLog.create({
          data: {
            userId: auth.userId,
            action: 'MISSION_CREATED',
            targetType: 'MISSION',
            targetId: created.id,
            details: { title: created.title, type: created.type, requirement: created.requirement },
          },
        })
        return created
      })

      return NextResponse.json({ success: true, message: 'Misi berhasil dibuat.', data: mission }, { status: 201 })
    }

    if (input.kind === 'dailyReward') {
      const parsed = dailyRewardSchema.safeParse(input.data)
      if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Data hadiah harian tidak valid.')

      const data = parsed.data
      if (data.item) {
        const item = await db.inventoryItem.findUnique({ where: { id: data.item }, select: { id: true } })
        if (!item) return fail('Item hadiah tidak ditemukan.')
      }
      const [frame, title, banner] = await Promise.all([
        data.frame ? db.avatarFrame.findUnique({ where: { id: data.frame }, select: { id: true } }) : null,
        data.title ? db.title.findUnique({ where: { id: data.title }, select: { id: true } }) : null,
        data.banner ? db.profileBanner.findUnique({ where: { id: data.banner }, select: { id: true } }) : null,
      ])
      if ((data.frame && !frame) || (data.title && !title) || (data.banner && !banner)) return fail('Kosmetik hadiah tidak ditemukan.')
      const reward = await db.$transaction(async (tx) => {
        await assertFounderInTransaction(tx, auth.userId)
        const matchingRewards = await tx.dailyReward.findMany({
          where: { day: data.day },
          select: { id: true },
          orderBy: { createdAt: 'asc' },
          take: 2,
        })
        if (matchingRewards.length > 1) {
          throw new Error('DUPLICATE_DAILY_REWARD_DAY')
        }
        const existing = matchingRewards[0] ?? null
        const saved = existing
          ? await tx.dailyReward.update({ where: { id: existing.id }, data: { coins: data.coins, exp: data.exp, item: data.item || null, frame: data.frame || null, title: data.title || null, banner: data.banner || null } })
          : await tx.dailyReward.create({ data: { day: data.day, coins: data.coins, exp: data.exp, item: data.item || null, frame: data.frame || null, title: data.title || null, banner: data.banner || null } })

        await tx.auditLog.create({
          data: {
            userId: auth.userId,
            action: 'DAILY_REWARD_UPDATED',
            targetType: 'DAILY_REWARD',
            targetId: saved.id,
            details: { day: data.day, coins: data.coins, exp: data.exp, item: data.item || null, frame: data.frame || null, title: data.title || null, banner: data.banner || null },
          },
        })
        return saved
      }, { isolationLevel: 'Serializable' })

      return NextResponse.json({ success: true, message: 'Hadiah harian berhasil disimpan.', data: reward })
    }

    return fail('Jenis pengaturan tidak dikenali.')
  } catch (error) {
    if (error instanceof Error && error.message === 'FOUNDER_ACCESS_REVOKED') return fail('Izin Founder sudah tidak tersedia.', 403)
    if (error instanceof Error && error.message === 'DUPLICATE_DAILY_REWARD_DAY') {
      return fail('Hari tersebut memiliki konfigurasi hadiah ganda. Periksa data hadiah harian terlebih dahulu.', 409)
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return fail('Konfigurasi hadiah berubah bersamaan. Muat ulang lalu coba lagi.', 409)
    }
    console.error('FOUNDER_REWARDS_POST_ERROR:', error)
    return fail('Gagal menyimpan pengaturan hadiah.', 500)
  }
  })
}

export async function PATCH(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await requireFounder(db)
    if (!auth.ok) return fail(auth.message, auth.status)

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return fail('Format permintaan tidak valid.')
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return fail('Format permintaan tidak valid.')
    }
    const input = body as Record<string, unknown>
    if (input.kind === 'inventoryItem') {
      const id = z.string().min(1).safeParse(input.id)
      const parsed = inventoryItemSchema.safeParse(input.data)
      if (!id.success || !parsed.success) return fail('Data perubahan item tidak valid.')
      const data = parsed.data
      const item = await db.$transaction(async (tx) => {
        await assertFounderInTransaction(tx, auth.userId)
        const updated = await tx.inventoryItem.update({ where: { id: id.data }, data: {
          name: data.name, description: data.description || null, type: data.type,
          itemId: data.itemId || null, value: data.value || null, price: data.price, isAvailable: data.isAvailable, isTransferable: data.isTransferable,
        } })
        await tx.auditLog.create({ data: {
          userId: auth.userId, action: 'INVENTORY_ITEM_UPDATED', targetType: 'INVENTORY_ITEM', targetId: updated.id,
          details: { name: updated.name, type: updated.type, price: updated.price, isAvailable: updated.isAvailable, isTransferable: updated.isTransferable },
        } })
        return updated
      })
      return NextResponse.json({ success: true, message: 'Item hadiah berhasil diperbarui.', data: item })
    }
    if (input.kind === 'mission') {
      const id = z.string().min(1).safeParse(input.id)
      const parsed = missionSchema.safeParse(input.data)
      if (!id.success || !parsed.success) return fail('Data perubahan misi tidak valid.')

      const data = parsed.data
      if (data.rewardItem) {
        const item = await db.inventoryItem.findUnique({ where: { id: data.rewardItem }, select: { id: true } })
        if (!item) return fail('Item hadiah tidak ditemukan.')
      }
      const [frame, title, banner] = await Promise.all([
        data.rewardFrame ? db.avatarFrame.findUnique({ where: { id: data.rewardFrame }, select: { id: true } }) : null,
        data.rewardTitle ? db.title.findUnique({ where: { id: data.rewardTitle }, select: { id: true } }) : null,
        data.rewardBanner ? db.profileBanner.findUnique({ where: { id: data.rewardBanner }, select: { id: true } }) : null,
      ])
      if ((data.rewardFrame && !frame) || (data.rewardTitle && !title) || (data.rewardBanner && !banner)) return fail('Kosmetik hadiah tidak ditemukan.')

      const mission = await db.$transaction(async (tx) => {
        await assertFounderInTransaction(tx, auth.userId)
        const saved = await tx.mission.update({
          where: { id: id.data },
          data: {
            title: data.title,
            description: data.description || null,
            type: data.type,
            requirement: data.requirement,
            rewardCoins: data.rewardCoins,
            rewardExp: data.rewardExp,
            rewardItem: data.rewardItem || null,
            rewardFrame: data.rewardFrame || null,
            rewardTitle: data.rewardTitle || null,
            rewardBanner: data.rewardBanner || null,
            isActive: data.isActive,
          },
        })
        await tx.auditLog.create({
          data: {
            userId: auth.userId,
            action: 'MISSION_UPDATED',
            targetType: 'MISSION',
            targetId: saved.id,
            details: { title: saved.title, type: saved.type, isActive: saved.isActive },
          },
        })
        return saved
      })

      return NextResponse.json({ success: true, message: 'Misi berhasil diperbarui.', data: mission })
    }

    if (input.kind === 'dailyReward') {
      const id = z.string().min(1).safeParse(input.id)
      const parsed = dailyRewardSchema.safeParse(input.data)
      if (!id.success || !parsed.success) return fail('Data hadiah harian tidak valid.')

      const data = parsed.data
      if (data.item) {
        const item = await db.inventoryItem.findUnique({ where: { id: data.item }, select: { id: true } })
        if (!item) return fail('Item hadiah tidak ditemukan.')
      }
      const [frame, title, banner] = await Promise.all([
        data.frame ? db.avatarFrame.findUnique({ where: { id: data.frame }, select: { id: true } }) : null,
        data.title ? db.title.findUnique({ where: { id: data.title }, select: { id: true } }) : null,
        data.banner ? db.profileBanner.findUnique({ where: { id: data.banner }, select: { id: true } }) : null,
      ])
      if ((data.frame && !frame) || (data.title && !title) || (data.banner && !banner)) return fail('Kosmetik hadiah tidak ditemukan.')
      const reward = await db.$transaction(async (tx) => {
        await assertFounderInTransaction(tx, auth.userId)
        const duplicateDay = await tx.dailyReward.findFirst({
          where: {
            day: data.day,
            id: { not: id.data },
          },
          select: { id: true },
        })
        if (duplicateDay) {
          throw new Error('DUPLICATE_DAILY_REWARD_DAY')
        }

        const saved = await tx.dailyReward.update({
          where: { id: id.data },
          data: { day: data.day, coins: data.coins, exp: data.exp, item: data.item || null, frame: data.frame || null, title: data.title || null, banner: data.banner || null },
        })
        await tx.auditLog.create({
          data: {
            userId: auth.userId,
            action: 'DAILY_REWARD_UPDATED',
            targetType: 'DAILY_REWARD',
            targetId: saved.id,
            details: { day: data.day, coins: data.coins, exp: data.exp, item: data.item || null, frame: data.frame || null, title: data.title || null, banner: data.banner || null },
          },
        })
        return saved
      }, { isolationLevel: 'Serializable' })

      return NextResponse.json({ success: true, message: 'Hadiah harian berhasil diperbarui.', data: reward })
    }

    return fail('Jenis pengaturan tidak dikenali.')
  } catch (error) {
    if (error instanceof Error && error.message === 'FOUNDER_ACCESS_REVOKED') return fail('Izin Founder sudah tidak tersedia.', 403)
    if (error instanceof Error && error.message === 'DUPLICATE_DAILY_REWARD_DAY') {
      return fail('Hari tersebut sudah memiliki konfigurasi hadiah. Pilih hari lain atau perbarui konfigurasi yang sudah ada.', 409)
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return fail('Konfigurasi hadiah berubah bersamaan. Muat ulang lalu coba lagi.', 409)
    }
    console.error('FOUNDER_REWARDS_PATCH_ERROR:', error)
    return fail('Gagal memperbarui pengaturan hadiah.', 500)
  }
  })
}
