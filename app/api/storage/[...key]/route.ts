import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Role } from '@prisma/client'

import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getStorageProvider } from '@/lib/storage/provider'
import { WatermarkService } from '@/lib/watermark/watermark.service'

type RouteContext = {
  params: Promise<{ key: string[] }>
}

const PUBLIC_FOLDERS = new Set(['covers', 'avatars', 'posts', 'comments', 'cosmetics', 'banners'])

function validKey(parts: string[]): string | null {
  if (
    !Array.isArray(parts) ||
    parts.length < 2 ||
    parts.some(
      (part) =>
        !part ||
        part === '.' ||
        part === '..' ||
        part.includes('/') ||
        part.includes('\\') ||
        part.includes(String.fromCharCode(0))
    )
  ) {
    return null
  }

  return parts.join('/')
}

function getMimeType(key: string): string {
  const extension = key.split('.').pop()?.toLowerCase()

  switch (extension) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg'
    case 'png':
      return 'image/png'
    case 'webp':
      return 'image/webp'
    case 'gif':
      return 'image/gif'
    case 'avif':
      return 'image/avif'
    case 'mp4':
      return 'video/mp4'
    case 'webm':
      return 'video/webm'
    default:
      return 'application/octet-stream'
  }
}

export async function GET(_request: Request, context: RouteContext) {
  return withRuntimePrisma(async (db) => {
    try {
    const { key: parts } = await context.params
    const key = validKey(parts)

    if (!key) {
      return NextResponse.json(
        { success: false, message: 'Storage key tidak valid' },
        { status: 400 }
      )
    }

    const folder = key.split('/')[0]
    const isProof = folder === 'proofs'
    const isChapterImage = folder === 'chapters'

    if (!isProof && !isChapterImage && !PUBLIC_FOLDERS.has(folder)) {
      return NextResponse.json(
        { success: false, message: 'File tidak ditemukan' },
        { status: 404 }
      )
    }

    let viewerIdentity: { id: string; username: string } | null = null
    let isPrivileged = false
    let isChapterPrivileged = false

    if (isProof || isChapterImage) {
      const session = await getServerSession(createAuthOptions(db))
      const userId = session?.user?.id

      if (isProof && !userId) {
        return NextResponse.json(
          { success: false, message: 'Unauthorized' },
          { status: 401 }
        )
      }

      if (userId) {
        const viewer = await db.user.findUnique({
          where: { id: userId },
          select: {
            role: true,
            username: true,
            isBanned: true,
            userRoles: { select: { role: true } },
          },
        })

        const viewerActive = await isActiveUser(userId, db)
        if (!viewer || viewer.isBanned || !viewerActive) {
          return NextResponse.json(
            { success: false, message: 'Tidak memiliki akses' },
            { status: 403 }
          )
        }

        viewerIdentity = { id: userId, username: viewer.username }
        const roles = new Set<Role>([
          viewer.role,
          ...viewer.userRoles.map((item) => item.role),
        ])
        isPrivileged =
          roles.has(Role.ADMIN) || roles.has(Role.FOUNDER)
        isChapterPrivileged =
          isPrivileged || roles.has(Role.MODERATOR)

        if (isProof) {
          const isOwner = key.startsWith('proofs/' + userId + '-')
          if (!isOwner && !isPrivileged) {
            return NextResponse.json(
              { success: false, message: 'Tidak memiliki akses' },
              { status: 403 }
            )
          }
        }
      }

      if (isChapterImage) {
        const image = await db.chapterImage.findUnique({
          where: { storageKey: key },
          select: {
            chapter: {
              select: {
                id: true,
                isPublished: true,
                isPremium: true,
                isLocked: true,
                coinPrice: true,
                waitEnabled: true,
                series: {
                  select: {
                    published: true,
                    is18Plus: true,
                    ownerId: true,
                    creator: { select: { userId: true } },
                  },
                },
              },
            },
          },
        })

        if (!image) {
          const userId = viewerIdentity?.id
          const isUploader =
            Boolean(userId) && (
              key.startsWith('chapters/' + userId + '/') ||
              key.startsWith('chapters/' + userId + '-')
            )

          if (!isUploader && !isChapterPrivileged) {
            return NextResponse.json(
              { success: false, message: 'File tidak ditemukan' },
              { status: 404 }
            )
          }
        } else {
          const chapter = image.chapter
          const userId = viewerIdentity?.id
          const isOwner = Boolean(userId) && (
            chapter.series.ownerId === userId ||
            chapter.series.creator?.userId === userId
          )
          const canManage = isChapterPrivileged || isOwner

          if (chapter.series.is18Plus) {
            return NextResponse.json(
              { success: false, message: 'Konten tidak tersedia' },
              { status: 404 }
            )
          }

          if (
            (!chapter.isPublished || !chapter.series.published) &&
            !canManage
          ) {
            return NextResponse.json(
              { success: false, message: 'File tidak ditemukan' },
              { status: 404 }
            )
          }

          const requiresUnlock =
            Boolean(chapter.isPremium || chapter.isLocked) &&
            Number(chapter.coinPrice || 0) > 0

          if (requiresUnlock && !canManage) {
            if (!userId) {
              return NextResponse.json(
                { success: false, message: 'Chapter Premium belum dibuka' },
                { status: 401 }
              )
            }

            const [entitlement, waitUnlock] = await Promise.all([
              db.chapterEntitlement.findUnique({
                where: {
                  userId_chapterId: {
                    userId,
                    chapterId: chapter.id,
                  },
                },
                select: { id: true },
              }),
              chapter.waitEnabled
                ? db.chapterWait.findUnique({
                    where: {
                      userId_chapterId: {
                        userId,
                        chapterId: chapter.id,
                      },
                    },
                    select: { chapterId: true },
                  })
                : Promise.resolve(null),
            ])

            if (!entitlement && !waitUnlock) {
              return NextResponse.json(
                { success: false, message: 'Chapter Premium belum dibuka' },
                { status: 403 }
              )
            }
          }
        }
      }
    }

    const storage = getStorageProvider()

    if (isProof || isChapterImage) {
      let file: Buffer

      if (
        'readPrivateFile' in storage &&
        typeof storage.readPrivateFile === 'function'
      ) {
        file = await storage.readPrivateFile(key)
      } else {
        const signedUrl = await storage.getSignedUrl(key, 60)
        const upstream = await fetch(signedUrl, { cache: 'no-store' })
        if (!upstream.ok) throw new Error('Private storage read failed')
        file = Buffer.from(await upstream.arrayBuffer())
      }

      // Never serve chapter pages without a watermark: anonymous requests
      // must not become a simple way to bypass the per-account watermark.
      const deliveredFile = isChapterImage
        ? await WatermarkService.applyWatermark(
            file,
            viewerIdentity?.id ?? 'GUEST',
            viewerIdentity?.username ?? 'GUEST',
            Date.now()
          )
        : file

      return new NextResponse(new Uint8Array(deliveredFile), {
        status: 200,
        headers: {
          'Content-Type': isChapterImage ? WatermarkService.getOutputMimeType(key) : getMimeType(key),
          'Content-Length': String(deliveredFile.length),
          'Cache-Control': 'private, no-store, max-age=0',
          'X-Content-Type-Options': 'nosniff',
          'Content-Disposition': 'inline',
          'Vary': 'Cookie',
        },
      })
    }

    const signedUrl = await storage.getSignedUrl(key, 300)
    if (storage.read) {
      const file = await storage.read(key)
      return new NextResponse(new Uint8Array(file), {
        status: 200,
        headers: {
          'Content-Type': getMimeType(key),
          'Content-Length': String(file.length),
          'Cache-Control': 'public, max-age=60',
          'X-Content-Type-Options': 'nosniff',
          'Content-Disposition': 'inline',
        },
      })
    }
    return NextResponse.redirect(signedUrl, {
      status: 302,
      headers: {
        'Cache-Control': 'public, max-age=60',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    console.error('Storage image access error:', error)
    return NextResponse.json(
      { success: false, message: 'Gambar tidak dapat diakses' },
      { status: 404 }
    )
    }
  })
}
