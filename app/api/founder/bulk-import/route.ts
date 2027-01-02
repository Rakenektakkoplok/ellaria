import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

type Kind = 'missions' | 'dailyRewards' | 'inventoryItems' | 'titles' | 'frames' | 'bannerEffects' | 'chatBubbles' | 'profileBanners'

function parseCsv(input: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < input.length; i++) {
    const char = input[i]
    if (char === '"') {
      if (quoted && input[i + 1] === '"') { cell += '"'; i++ }
      else quoted = !quoted
    } else if (char === ',' && !quoted) {
      row.push(cell.trim()); cell = ''
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && input[i + 1] === '\n') i++
      row.push(cell.trim()); cell = ''
      if (row.some(value => value.length)) rows.push(row)
      row = []
    } else cell += char
  }
  if (quoted) throw new Error('CSV memiliki tanda kutip yang tidak berpasangan.')
  row.push(cell.trim())
  if (row.some(value => value.length)) rows.push(row)
  return rows
}

const bool = (value: string | undefined, fallback = false): boolean | undefined => {
  if (value === undefined || value.trim() === '') return fallback
  const normalized = value.trim().toLowerCase()
  if (['true', '1', 'yes', 'ya'].includes(normalized)) return true
  if (['false', '0', 'no', 'tidak'].includes(normalized)) return false
  return undefined
}
const number = (value: string | undefined) => value === '' || value === undefined ? NaN : Number(value)
const nullable = (value: string | undefined) => value ? value : null

const missionSchema = z.object({
  title: z.string().trim().min(3).max(100), description: z.string().trim().max(500).nullable(),
  type: z.enum(['DAILY', 'WEEKLY', 'SPECIAL']), requirement: z.number().int().min(1).max(1000000),
  rewardCoins: z.number().int().min(0).max(100000000), rewardExp: z.number().int().min(0).max(100000000),
  rewardItem: z.string().trim().max(128).nullable(), rewardFrame: z.string().trim().max(128).nullable(),
  rewardTitle: z.string().trim().max(128).nullable(), rewardBanner: z.string().trim().max(128).nullable(), isActive: z.boolean(),
})
const dailySchema = z.object({
  day: z.number().int().min(1).max(7), coins: z.number().int().min(0).max(100000000),
  exp: z.number().int().min(0).max(100000000), item: z.string().trim().max(128).nullable(),
  frame: z.string().trim().max(128).nullable(), title: z.string().trim().max(128).nullable(),
  banner: z.string().trim().max(128).nullable(),
})
const inventorySchema = z.object({
  name: z.string().trim().min(2).max(80), description: z.string().trim().max(300).nullable(),
  type: z.string().trim().min(2).max(40), itemId: z.string().trim().max(191).nullable(),
  value: z.string().trim().max(500).nullable(), price: z.number().int().min(0).max(100000000),
  isAvailable: z.boolean(), isTransferable: z.boolean(),
})
const titleSchema = z.object({
  name: z.string().trim().min(2).max(80), description: z.string().trim().max(300).nullable(),
  color: z.string().trim().max(32).nullable(), price: z.number().int().min(0).max(100000000), isAvailable: z.boolean(),
})
const frameSchema = z.object({
  name: z.string().trim().min(2).max(80), description: z.string().trim().max(300).nullable(),
  category: z.string().trim().min(2).max(40), price: z.number().int().min(0).max(100000000), isAvailable: z.boolean(),
})
const styleSchema = z.object({
  name: z.string().trim().min(2).max(80), description: z.string().trim().max(300).nullable(),
  style: z.string().trim().min(2).max(40), price: z.number().int().min(0).max(100000000), isAvailable: z.boolean(),
})
const profileBannerSchema = z.object({
  name: z.string().trim().min(2).max(80), description: z.string().trim().max(300).nullable(),
  image: z.string().url().max(2048).refine((value) => { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'res.cloudinary.com' }),
  price: z.number().int().min(0).max(100000000), isAvailable: z.boolean(),
})

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login terlebih dahulu.' }, { status: 401 })

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
    })
    const active = user ? await isActiveUser(session.user.id, db) : false
    const roles = new Set([...(user ? [user.role] : []), ...(user?.userRoles.map(item => item.role) ?? [])])
    if (!user || user.isBanned || !active || !roles.has('FOUNDER')) {
      return NextResponse.json({ success: false, message: 'Bulk Import hanya dapat digunakan Founder.' }, { status: 403 })
    }

    let parsedBody: unknown
    try {
      parsedBody = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format data import tidak valid.' }, { status: 400 })
    }
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return NextResponse.json({ success: false, message: 'Format data import tidak valid.' }, { status: 400 })
    }
    const body = parsedBody as Record<string, unknown>
    const kind = body.kind as Kind
    const supported: Kind[] = ['missions', 'dailyRewards', 'inventoryItems', 'titles', 'frames', 'bannerEffects', 'chatBubbles', 'profileBanners']
    if (!supported.includes(kind)) return NextResponse.json({ success: false, message: 'Kategori import tidak dikenal.' }, { status: 400 })
    const csv = body.csv
    if (typeof csv !== 'string' || csv.length > 1024 * 1024) {
      return NextResponse.json({ success: false, message: 'File CSV wajib diisi dan maksimal 1 MB.' }, { status: 400 })
    }

    const parsedRows = parseCsv(csv)
    if (parsedRows.length < 2) return NextResponse.json({ success: false, message: 'CSV belum memiliki baris data.' }, { status: 400 })
    if (parsedRows.length > 501) return NextResponse.json({ success: false, message: 'Maksimal 500 baris per batch.' }, { status: 400 })

    const headers = parsedRows[0].map(value => value.replace(/^\uFEFF/, ''))
    const assetPayload = z.array(z.object({
      fileName: z.string().min(1).max(255),
      url: z.string().url().max(2048).refine((value) => {
        const parsed = new URL(value)
        return parsed.protocol === 'https:' && parsed.hostname === 'res.cloudinary.com'
      }),
    })).max(100).safeParse(body.assets ?? [])
    if (!assetPayload.success) return NextResponse.json({ success: false, message: 'Daftar aset banner tidak valid.' }, { status: 400 })
    const assetMap = new Map(assetPayload.data.map((asset) => [asset.fileName, asset.url]))
    if (kind === 'profileBanners' && assetMap.size === 0) return NextResponse.json({ success: false, message: 'Pilih dan unggah gambar Profile Banner terlebih dahulu.' }, { status: 400 })

    const expected: Record<Kind, string[]> = {
      missions: ['title','description','type','requirement','rewardCoins','rewardExp','rewardItem','rewardFrame','rewardTitle','rewardBanner','isActive'],
      dailyRewards: ['day','coins','exp','item','frame','title','banner'],
      inventoryItems: ['name','description','type','itemId','value','price','isAvailable','isTransferable'],
      titles: ['name','description','color','price','isAvailable'],
      frames: ['name','description','category','price','isAvailable'],
      bannerEffects: ['name','description','style','price','isAvailable'],
      chatBubbles: ['name','description','style','price','isAvailable'],
      profileBanners: ['name','description','imageFile','price','isAvailable'],
    }
    if (headers.length !== expected[kind].length || expected[kind].some((header, index) => headers[index] !== header)) {
      return NextResponse.json({ success: false, message: `Header CSV tidak sesuai. Unduh template kategori ${kind}.` }, { status: 400 })
    }

    const issues: string[] = []
    const records: Array<Record<string, unknown> | null> = parsedRows.slice(1).map((values, index) => {
      if (values.length !== headers.length) { issues.push(`Baris ${index + 2}: jumlah kolom tidak sesuai.`); return null }
      const raw = Object.fromEntries(headers.map((header, i) => [header, values[i]]))
      let value: Record<string, unknown>
      if (kind === 'missions') value = {
        title: raw.title, description: nullable(raw.description), type: raw.type, requirement: number(raw.requirement),
        rewardCoins: number(raw.rewardCoins), rewardExp: number(raw.rewardExp), rewardItem: nullable(raw.rewardItem),
        rewardFrame: nullable(raw.rewardFrame), rewardTitle: nullable(raw.rewardTitle), rewardBanner: nullable(raw.rewardBanner),
        isActive: bool(raw.isActive, true),
      }
      else if (kind === 'dailyRewards') value = {
        day: number(raw.day), coins: number(raw.coins), exp: number(raw.exp), item: nullable(raw.item),
        frame: nullable(raw.frame), title: nullable(raw.title), banner: nullable(raw.banner),
      }
      else if (kind === 'inventoryItems') value = {
        name: raw.name, description: nullable(raw.description), type: raw.type, itemId: nullable(raw.itemId),
        value: nullable(raw.value), price: number(raw.price), isAvailable: bool(raw.isAvailable), isTransferable: bool(raw.isTransferable),
      }
      else if (kind === 'titles') value = {
        name: raw.name, description: nullable(raw.description), color: nullable(raw.color),
        price: number(raw.price), isAvailable: bool(raw.isAvailable),
      }
      else if (kind === 'frames') value = {
        name: raw.name, description: nullable(raw.description), category: raw.category,
        price: number(raw.price), isAvailable: bool(raw.isAvailable),
      }
      else if (kind === 'profileBanners') value = {
        name: raw.name, description: nullable(raw.description), image: assetMap.get(raw.imageFile) || '',
        price: number(raw.price), isAvailable: bool(raw.isAvailable),
      }
      else value = {
        name: raw.name, description: nullable(raw.description), style: raw.style,
        price: number(raw.price), isAvailable: bool(raw.isAvailable),
      }

      const schema = kind === 'missions' ? missionSchema
        : kind === 'dailyRewards' ? dailySchema
        : kind === 'inventoryItems' ? inventorySchema
        : kind === 'titles' ? titleSchema
        : kind === 'frames' ? frameSchema : kind === 'profileBanners' ? profileBannerSchema : styleSchema
      const checked = schema.safeParse(value)
      if (!checked.success) { issues.push(`Baris ${index + 2}: ${checked.error.issues[0]?.message || 'Data tidak valid.'}`); return null }
      return checked.data
    })

    if (issues.length) return NextResponse.json({
      success: false, message: 'Validasi gagal. Tidak ada data yang disimpan.', errors: issues.slice(0, 30),
    }, { status: 400 })

    const data = records.filter((row): row is Record<string, unknown> => row !== null)
    if (
      kind === 'dailyRewards' &&
      new Set((data as z.infer<typeof dailySchema>[]).map((row) => row.day)).size !== data.length
    ) {
      return NextResponse.json({ success: false, message: 'Nomor hari tidak boleh berulang dalam satu file.' }, { status: 400 })
    }

    // Verify reward references against their exact model, not a combined list of IDs.
    if (kind === 'missions' || kind === 'dailyRewards') {
      const missionRows = data as z.infer<typeof missionSchema>[]
      const dailyRows = data as z.infer<typeof dailySchema>[]
      const refs = kind === 'missions'
        ? {
            item: missionRows.map((row) => row.rewardItem).filter((id): id is string => typeof id === 'string'),
            frame: missionRows.map((row) => row.rewardFrame).filter((id): id is string => typeof id === 'string'),
            title: missionRows.map((row) => row.rewardTitle).filter((id): id is string => typeof id === 'string'),
            banner: missionRows.map((row) => row.rewardBanner).filter((id): id is string => typeof id === 'string'),
          }
        : {
            item: dailyRows.map((row) => row.item).filter((id): id is string => typeof id === 'string'),
            frame: dailyRows.map((row) => row.frame).filter((id): id is string => typeof id === 'string'),
            title: dailyRows.map((row) => row.title).filter((id): id is string => typeof id === 'string'),
            banner: dailyRows.map((row) => row.banner).filter((id): id is string => typeof id === 'string'),
          }
      const [items, frames, titles, banners] = await Promise.all([
        refs.item.length ? db.inventoryItem.findMany({ where: { id: { in: refs.item } }, select: { id: true } }) : [],
        refs.frame.length ? db.avatarFrame.findMany({ where: { id: { in: refs.frame } }, select: { id: true } }) : [],
        refs.title.length ? db.title.findMany({ where: { id: { in: refs.title } }, select: { id: true } }) : [],
        refs.banner.length ? db.profileBanner.findMany({ where: { id: { in: refs.banner } }, select: { id: true } }) : [],
      ])
      const checks = [
        [refs.item, new Set(items.map(item => item.id))],
        [refs.frame, new Set(frames.map(item => item.id))],
        [refs.title, new Set(titles.map(item => item.id))],
        [refs.banner, new Set(banners.map(item => item.id))],
      ] as const
      if (checks.some(([ids, valid]) => ids.some((id) => !valid.has(id)))) {
        return NextResponse.json({ success: false, message: 'Ada ID hadiah yang tidak ditemukan pada kategori yang benar. Periksa kembali kolom ID.' }, { status: 400 })
      }
    }

    const result = await db.$transaction(async tx => {
      const actor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
      })
      const actorRoles = new Set([
        ...(actor ? [actor.role] : []),
        ...(actor?.userRoles.map((item) => item.role) ?? []),
      ])
      if (!actor || actor.isBanned || !actorRoles.has('FOUNDER')) throw new Error('FOUNDER_ACCESS_REVOKED')

      let imported = 0
      let skipped = 0
      for (const rawRow of data) {
        if (kind === 'dailyRewards') {
          const row = rawRow as z.infer<typeof dailySchema>
          const existing = await tx.dailyReward.findFirst({ where: { day: row.day }, orderBy: { createdAt: 'asc' } })
          if (existing) await tx.dailyReward.update({ where: { id: existing.id }, data: row })
          else await tx.dailyReward.create({ data: row })
          imported++
        } else if (kind === 'missions') {
          const row = rawRow as z.infer<typeof missionSchema>
          const duplicate = await tx.mission.findFirst({ where: { title: row.title, type: row.type }, select: { id: true } })
          if (duplicate) { skipped++; continue }
          const created = await tx.mission.create({ data: row })
          await tx.auditLog.create({ data: { userId: session.user.id, action: 'MISSION_CREATED', targetType: 'MISSION', targetId: created.id, details: { title: created.title, type: created.type, source: 'BULK_IMPORT' } } })
          imported++
        } else if (kind === 'inventoryItems') {
          const row = rawRow as z.infer<typeof inventorySchema>
          const duplicate = await tx.inventoryItem.findFirst({ where: { name: row.name, type: row.type }, select: { id: true } })
          if (duplicate) { skipped++; continue }
          const created = await tx.inventoryItem.create({ data: row })
          await tx.auditLog.create({ data: { userId: session.user.id, action: 'INVENTORY_ITEM_CREATED', targetType: 'INVENTORY_ITEM', targetId: created.id, details: { name: created.name, type: created.type, source: 'BULK_IMPORT' } } })
          imported++
        } else if (kind === 'titles') {
          const row = rawRow as z.infer<typeof titleSchema>
          const duplicate = await tx.title.findFirst({ where: { name: row.name }, select: { id: true } })
          if (duplicate) { skipped++; continue }
          const created = await tx.title.create({ data: row })
          await tx.auditLog.create({ data: { userId: session.user.id, action: 'COSMETIC_BULK_IMPORTED', targetType: 'TITLE', targetId: created.id, details: { name: created.name, source: 'BULK_IMPORT' } } })
          imported++
        } else if (kind === 'frames') {
          const row = rawRow as z.infer<typeof frameSchema>
          const duplicate = await tx.avatarFrame.findFirst({ where: { name: row.name }, select: { id: true } })
          if (duplicate) { skipped++; continue }
          const created = await tx.avatarFrame.create({ data: { ...row, image: null } })
          await tx.auditLog.create({ data: { userId: session.user.id, action: 'COSMETIC_BULK_IMPORTED', targetType: 'AVATAR_FRAME', targetId: created.id, details: { name: created.name, source: 'BULK_IMPORT' } } })
          imported++
        } else if (kind === 'bannerEffects') {
          const row = rawRow as z.infer<typeof styleSchema>
          const duplicate = await tx.bannerEffect.findFirst({ where: { name: row.name }, select: { id: true } })
          if (duplicate) { skipped++; continue }
          const created = await tx.bannerEffect.create({ data: row })
          await tx.auditLog.create({ data: { userId: session.user.id, action: 'COSMETIC_BULK_IMPORTED', targetType: 'BANNER_EFFECT', targetId: created.id, details: { name: created.name, source: 'BULK_IMPORT' } } })
          imported++
        } else if (kind === 'profileBanners') {
          const row = rawRow as z.infer<typeof profileBannerSchema>
          const duplicate = await tx.profileBanner.findFirst({ where: { name: row.name }, select: { id: true } })
          if (duplicate) { skipped++; continue }
          const created = await tx.profileBanner.create({ data: row })
          await tx.auditLog.create({ data: { userId: session.user.id, action: 'COSMETIC_BULK_IMPORTED', targetType: 'PROFILE_BANNER', targetId: created.id, details: { name: created.name, source: 'BULK_IMPORT' } } })
          imported++
        } else {
          const row = rawRow as z.infer<typeof styleSchema>
          const duplicate = await tx.chatBubble.findFirst({ where: { name: row.name }, select: { id: true } })
          if (duplicate) { skipped++; continue }
          const created = await tx.chatBubble.create({ data: row })
          await tx.auditLog.create({ data: { userId: session.user.id, action: 'COSMETIC_BULK_IMPORTED', targetType: 'CHAT_BUBBLE', targetId: created.id, details: { name: created.name, source: 'BULK_IMPORT' } } })
          imported++
        }
      }
      await tx.auditLog.create({
        data: { userId: session.user.id, action: 'BULK_IMPORT_COMPLETED', targetType: 'BULK_IMPORT', targetId: kind, details: { kind, imported, skipped, rowCount: data.length } },
      })
      return { imported, skipped }
    })

    return NextResponse.json({ success: true, message: 'Import selesai.', ...result })
  } catch (error) {
    if (error instanceof Error && error.message === 'FOUNDER_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Izin Founder sudah tidak tersedia. Tidak ada perubahan batch yang disimpan.' }, { status: 403 })
    }
    console.error('FOUNDER_BULK_IMPORT_ERROR:', error)
    return NextResponse.json({
      success: false,
      message: error instanceof Error && error.message.includes('kutip') ? error.message : 'Import gagal. Tidak ada batch yang berhasil diselesaikan.',
    }, { status: 500 })
  }
  })
}
