
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Role } from '@prisma/client'

import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { getStorageProvider } from '@/lib/storage/provider'
import { WatermarkService } from '@/lib/watermark/watermark.service'

type RouteContext = {
  params: Promise<{ key: string[] }>
}

const PUBLIC_FOLDERS = new Set([
  'covers',
  'avatars',
  'posts',
])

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
        part.includes('\0')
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
    default:
      return 'application/octet-stream'
  }
}

export async function GET(
  _request: Request,
  context: RouteContext
) {
  try {
    const params = await context.params
    const key = validKey(params.key)

    if (!key) {
      return NextResponse.json(
        { success: false, message: 'Storage key tidak valid' },
        { status: 400 }
      )
    }

    let viewerIdentity: { id: string; username: string } | null = null
    const folder = key.split('/')[0]
    const isProof = folder === 'proofs'
    const isChapterImage = folder === 'chapters'

    if (
      !isProof &&
      !isChapterImage &&
      !PUBLIC_FOLDERS.has(folder)
    ) {
      return NextResponse.json(
        { success: false, message: 'File tidak ditemukan' },
        { status: 404 }
      )
    }

    if (isProof || isChapterImage) {
      const session = await getServerSession(authOptions)

      if (!session?.user?.id) {
        return NextResponse.json(
          { success: false, message: 'Unauthorized' },
          { status: 401 }
        )
      }

      const viewer = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
          role: true,
          username: true,
          isBanned: true,
          userRoles: {
            select: { role: true },
          },
        },
      })

      if (!viewer || viewer.isBanned) {
        return NextResponse.json(
          { success: false, message: 'Tidak memiliki akses' },
          { status: 403 }
        )
      }

      viewerIdentity = { id: session.user.id, username: viewer.username }

      const roles = new Set<Role>([
        viewer.role,
        ...viewer.userRoles.map((item) => item.role),
      ])

      const isPrivileged =
        roles.has(Role.ADMIN) ||
        roles.has(Role.FOUNDER)

      const isChapterPrivileged =
        isPrivileged ||
        roles.has(Role.MODERATOR)

      if (isProof) {
        const isOwner = key.startsWith(
          `proofs/${session.user.id}-`
        )

        if (!isOwner && !isPrivileged) {
          return NextResponse.json(
            { success: false, message: 'Tidak memiliki akses' },
            { status: 403 }
          )
        }
      }

      if (isChapterImage) {
        const image = await prisma.chapterImage.findFirst({
          where: { storageKey: key },
          select: {
            chapter: {
              select: {
                id: true,
                isPublished: true,
                isPremium: true,
                isLocked: true,
                coinPrice: true,
                series: {
                  select: {
                    published: true,
                    ownerId: true,
                    creator: {
                      select: { userId: true },
                    },
                  },
                },
              },
            },
          },
        })

        if (!image) {
          const isUploader = key.startsWith(
            `chapters/${session.user.id}-`
          )

          if (!isUploader && !isChapterPrivileged) {
            return NextResponse.json(
              { success: false, message: 'File tidak ditemukan' },
              { status: 404 }
            )
          }
        } else {
          const chapter = image.chapter

          const isOwner =
            chapter.series.ownerId === session.user.id ||
            chapter.series.creator?.userId === session.user.id

          if (
            (!chapter.isPublished || !chapter.series.published) &&
            !isOwner &&
            !isChapterPrivileged
          ) {
            return NextResponse.json(
              { success: false, message: 'File tidak ditemukan' },
              { status: 404 }
            )
          }

          const requiresUnlock =
            Boolean(chapter.isPremium || chapter.isLocked) &&
            Number(chapter.coinPrice || 0) > 0

          if (
            requiresUnlock &&
            !isOwner &&
            !isChapterPrivileged
          ) {
            const entitlement =
              await prisma.chapterEntitlement.findUnique({
                where: {
                  userId_chapterId: {
                    userId: session.user.id,
                    chapterId: chapter.id,
                  },
                },
                select: { id: true },
              })

            if (!entitlement) {
              return NextResponse.json(
                {
                  success: false,
                  message: 'Chapter Premium belum dibuka',
                },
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

      const deliveredFile =
        isChapterImage && viewerIdentity
          ? await WatermarkService.applyWatermark(
              file,
              viewerIdentity.id,
              viewerIdentity.username,
              Date.now()
            )
          : file

      return new NextResponse(new Uint8Array(deliveredFile), {
        status: 200,
        headers: {
          'Content-Type': getMimeType(key),
          'Content-Length': String(deliveredFile.length),
          'Cache-Control': 'private, no-store, max-age=0',
          'X-Content-Type-Options': 'nosniff',
          'Content-Disposition': 'inline',
          'Vary': 'Cookie',
        },
      })
    }

    const signedUrl = await storage.getSignedUrl(key, 300)

    return NextResponse.redirect(signedUrl, {
      status: 302,
      headers: {
        'Cache-Control':
          isProof || isChapterImage
            ? 'private, no-store, max-age=0'
            : 'public, max-age=60',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    console.error('Storage image access error:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gambar tidak dapat diakses',
      },
      { status: 404 }
    )
  }
}
    
