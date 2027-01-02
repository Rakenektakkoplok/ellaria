
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getStorageProvider } from '@/lib/storage/provider'
import { Role } from '@prisma/client'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const MIN_AGE_MS = 24 * 60 * 60 * 1000
const keySchema = z.string().min(1).max(500)
  .regex(/^chapters\/[a-zA-Z0-9._/-]+$/)
  .refine(key => !key.split('/').some(part => part === '.' || part === '..'))

async function getAdmin(db: import('@prisma/client').PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) return null

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = await isActiveUser(session.user.id, db)
  if (!user || user.isBanned || !active) return null

  const roles = new Set<Role>([
    user.role,
    ...user.userRoles.map(item => item.role),
  ])

  if (!roles.has(Role.ADMIN) && !roles.has(Role.FOUNDER)) return null

  return user
}

async function getReferencedKeys(keys: string[], db: import('@prisma/client').PrismaClient) {
  const referenced = new Set<string>()
  const chunkSize = 40

  for (let i = 0; i < keys.length; i += chunkSize) {
    const chunk = keys.slice(i, i + chunkSize)

    const conditions = chunk.flatMap(key => {
      const filename = key.split('/').pop() || key

      return [
        { url: { contains: key } },
        { url: { contains: filename } },
      ]
    })

    const rows = await db.chapterImage.findMany({
      where: {
        OR: [
          { storageKey: { in: chunk } },
          ...conditions,
        ],
      },
      select: {
        storageKey: true,
        url: true,
      },
    })

    for (const key of chunk) {
      const filename = key.split('/').pop() || key

      if (rows.some(row =>
        row.storageKey === key ||
        Boolean(row.url?.includes(key)) ||
        Boolean(row.url?.includes(filename))
      )) {
        referenced.add(key)
      }
    }
  }

  return referenced
}

async function getCandidates(db: import('@prisma/client').PrismaClient) {
  const storage = getStorageProvider()

  if (!storage.list) {
    throw new Error('Storage provider belum mendukung list().')
  }

  const files = await storage.list('chapters')
  const cutoff = Date.now() - MIN_AGE_MS

  const oldFiles = files.filter(file =>
    file.key.startsWith('chapters/') &&
    file.lastModified !== null &&
    file.lastModified.getTime() <= cutoff
  )

  if (!oldFiles.length) return []

  const keys = oldFiles.map(file => file.key)
  const referenced = await getReferencedKeys(keys, db)

  return oldFiles
    .filter(file => !referenced.has(file.key))
    .map(file => ({
      key: file.key,
      size: file.size,
      lastModified: file.lastModified?.toISOString() ?? null,
    }))
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const admin = await getAdmin(db)

    if (!admin) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses.' },
        { status: 403 }
      )
    }

    const candidates = await getCandidates(db)

    return NextResponse.json({
      success: true,
      data: candidates,
      minimumAgeHours: 24,
    })
  } catch (error) {
    console.error('STORAGE ORPHANS GET ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal memeriksa storage.' },
      { status: 500 }
    )
  }
  })
}
export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const admin = await getAdmin(db)

    if (!admin) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses.' },
        { status: 403 }
      )
    }

    const body = await req.json()
    const parsed = z.object({
      keys: z.array(keySchema).min(1).max(100),
    }).safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Daftar file tidak valid.' },
        { status: 400 }
      )
    }

    const keys = [...new Set(parsed.data.keys)]
    const candidates = await getCandidates(db)
    const allowed = new Set(candidates.map(file => file.key))
    const eligible = keys.filter(key => allowed.has(key))

    if (!eligible.length) {
      return NextResponse.json({
        success: true,
        deleted: [],
        skipped: keys,
        message: 'Tidak ada file yang memenuhi syarat penghapusan.',
      })
    }

    const referenced = await getReferencedKeys(eligible, db)
    const safeKeys = eligible.filter(key => !referenced.has(key))
    const skipped = keys.filter(key => !safeKeys.includes(key))

    const storage = getStorageProvider()
    const deleted: string[] = []
    const failed: string[] = []

    for (const key of safeKeys) {
      try {
        await storage.delete(key)
        deleted.push(key)
      } catch (error) {
        console.error('STORAGE ORPHAN DELETE ERROR:', key, error)
        failed.push(key)
      }
    }

    if (deleted.length) {
      await db.auditLog.create({
        data: {
          userId: admin.id,
          action: 'STORAGE_ORPHANS_DELETED',
          targetType: 'Storage',
          details: {
            deletedKeys: deleted,
            failedKeys: failed,
            skippedKeys: skipped,
          },
          ipAddress: req.headers.get('x-forwarded-for')
            ?.split(',')[0]?.trim() || null,
          userAgent: req.headers.get('user-agent') || null,
        },
      })
    }

    return NextResponse.json({
      success: true,
      deleted,
      failed,
      skipped,
      message: `${deleted.length} file berhasil dihapus.`,
    })
  } catch (error) {
    console.error('STORAGE ORPHANS DELETE ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal membersihkan storage.' },
      { status: 500 }
    )
  }
  })
}
