
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { getStorageProvider } from '@/lib/storage/provider'
import { uploadToCloudinary } from '@/lib/storage/Cloudinary'
import { isActiveUser } from '@/lib/users/is-active-user'
import { Role } from '@prisma/client'
import { z } from 'zod'
import { randomUUID } from 'crypto'

const uploadSchema = z.object({
  file: z.string().min(1),
  fileName: z.string().min(1).max(255),
  mimeType: z.enum([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/webm',
  ]),
  folder: z.enum([
    'proofs',
    'covers',
    'chapters',
    'avatars',
    'posts',
    'comments',
    'cosmetics',
    'banners',
  ]).default('proofs'),
  chapterId: z.string().optional(),
})

const MAX_FILE_SIZE = 5 * 1024 * 1024
const CHAPTER_MAX_SIZE = 3 * 1024 * 1024
const AVATAR_MAX_SIZE = 3 * 1024 * 1024
const PROOF_MAX_SIZE = 3 * 1024 * 1024
const COSMETIC_MAX_SIZE = 3 * 1024 * 1024
const VIDEO_MAX_SIZE = 3 * 1024 * 1024

async function getCurrentUserRoles(userId: string, db: import('@prisma/client').PrismaClient) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      isBanned: true,
      userRoles: {
        select: { role: true },
      },
    },
  })

  const active = await isActiveUser(userId, db)
  if (!user || user.isBanned || !active) return null

  return Array.from(
    new Set([
      user.role,
      ...user.userRoles.map((item) => item.role),
    ])
  )
}

function getImageType(buffer: Buffer): string | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'image/jpeg'
  }

  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([
        0x89, 0x50, 0x4e, 0x47,
        0x0d, 0x0a, 0x1a, 0x0a,
      ])
    )
  ) {
    return 'image/png'
  }

  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp'
  }

  if (buffer.length >= 6) {
    const signature = buffer.toString('ascii', 0, 6)
    if (signature === 'GIF87a' || signature === 'GIF89a') return 'image/gif'
  }

  return null
}

function decodeImage(
  input: string,
  expectedMime: string,
  maxSize: number
): Buffer | null {
  let base64 = input

  if (input.startsWith('data:')) {
    const match = input.match(
      /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/
    )

    if (!match || match[1] !== expectedMime) {
      return null
    }

    base64 = match[2]
  }

  if (
    !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) ||
    base64.length % 4 !== 0
  ) {
    return null
  }

  const estimatedSize = Math.floor(
    (base64.length * 3) / 4
  )

  if (estimatedSize > maxSize + 2) {
    return null
  }

  const buffer = Buffer.from(base64, 'base64')

  if (!buffer.length || buffer.length > maxSize) {
    return null
  }

  if (buffer.toString('base64') !== base64) {
    return null
  }

  if (getImageType(buffer) !== expectedMime) {
    return null
  }

  return buffer
}

function decodeVideo(input: string, expectedMime: string): Buffer | null {
  let base64 = input
  if (input.startsWith('data:')) {
    const match = input.match(/^data:(video\/(?:mp4|webm));base64,([A-Za-z0-9+/]+={0,2})$/)
    if (!match || match[1] !== expectedMime) return null
    base64 = match[2]
  }

  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) return null
  const estimatedSize = Math.floor((base64.length * 3) / 4)
  if (estimatedSize > VIDEO_MAX_SIZE + 2) return null

  const buffer = Buffer.from(base64, 'base64')
  if (!buffer.length || buffer.length > VIDEO_MAX_SIZE || buffer.toString('base64') !== base64) return null

  const isMp4 = expectedMime === 'video/mp4' &&
    buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp'
  const isWebm = expectedMime === 'video/webm' &&
    buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))

  return isMp4 || isWebm ? buffer : null
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        isBanned: true,
      },
    })

    const active = await isActiveUser(session.user.id, db)
    if (!user || user.isBanned || !active) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akun tidak diizinkan mengunggah file.',
        },
        { status: 403 }
      )
    }

    let body: unknown

    try {
      if (req.headers.get('content-type')?.toLowerCase().includes('multipart/form-data')) {
        const formData = await req.formData()
        const uploadedFile = formData.get('file')
        if (!(uploadedFile instanceof File)) {
          return NextResponse.json(
            { success: false, message: 'File upload tidak ditemukan.' },
            { status: 400 }
          )
        }
        if (uploadedFile.size <= 0 || uploadedFile.size > MAX_FILE_SIZE) {
          return NextResponse.json(
            { success: false, message: 'Ukuran file tidak valid atau melebihi batas upload.' },
            { status: 413 }
          )
        }

        const fileBuffer = Buffer.from(await uploadedFile.arrayBuffer())
        body = {
          file: fileBuffer.toString('base64'),
          fileName: formData.get('fileName') || uploadedFile.name,
          mimeType: formData.get('mimeType') || uploadedFile.type,
          folder: formData.get('folder') || 'proofs',
          chapterId: formData.get('chapterId') || undefined,
        }
      } else {
        body = await req.json()
      }
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: 'Format permintaan tidak valid.',
        },
        { status: 400 }
      )
    }

    const validated = uploadSchema.safeParse(body)

    if (!validated.success) {
      return NextResponse.json(
        {
          success: false,
          message: 'Input upload tidak valid.',
        },
        { status: 400 }
      )
    }

    const data = validated.data

    if (data.folder === 'banners') {
      const roles = await getCurrentUserRoles(user.id, db)
      const canManageBanners = roles?.some(
        (role) => role === Role.ADMIN || role === Role.FOUNDER
      )
      if (!canManageBanners) {
        return NextResponse.json({ success: false, message: 'Hanya tim pengelola yang dapat mengunggah banner.' }, { status: 403 })
      }
    }

    if (data.folder === 'cosmetics') {
      const roles = await getCurrentUserRoles(user.id, db)
      if (!roles?.includes(Role.FOUNDER)) {
        return NextResponse.json(
          { success: false, message: 'Hanya Founder yang dapat mengunggah aset kosmetik.' },
          { status: 403 }
        )
      }
    }

    if (data.folder === 'chapters') {
      if (!data.chapterId) {
        return NextResponse.json(
          {
            success: false,
            message: 'Chapter ID wajib disertakan.',
          },
          { status: 400 }
        )
      }

      const roles = await getCurrentUserRoles(user.id, db)

      const canManageAll = roles?.some(
        (role) =>
          role === Role.ADMIN ||
          role === Role.FOUNDER
      )

      const canCreate = roles?.some(
        (role) =>
          role === Role.CREATOR ||
          role === Role.ADMIN ||
          role === Role.FOUNDER
      )

      if (!roles || !canCreate) {
        return NextResponse.json(
          {
            success: false,
            message: 'Role akun tidak diizinkan mengunggah halaman chapter.',
          },
          { status: 403 }
        )
      }

      const chapter = await db.chapter.findUnique({
        where: { id: data.chapterId },
        select: {
          id: true,
          series: {
            select: {
              ownerId: true,
              owner: { select: { role: true, userRoles: { select: { role: true } } } },
              creator: {
                select: {
                  userId: true,
                  user: { select: { role: true, userRoles: { select: { role: true } } } },
                },
              },
            },
          },
        },
      })

      if (!chapter) {
        return NextResponse.json(
          {
            success: false,
            message: 'Chapter tidak ditemukan.',
          },
          { status: 404 }
        )
      }

      const isSeriesOwner =
        chapter.series.ownerId === user.id

      const isCreator =
        chapter.series.creator?.userId === user.id

      if (
        !canManageAll &&
        !isSeriesOwner &&
        !isCreator
      ) {
        return NextResponse.json(
          {
            success: false,
            message: 'Kamu tidak memiliki akses ke chapter ini.',
          },
          { status: 403 }
        )
      }

      const ownerRoles = [
        ...(chapter.series.owner ? [chapter.series.owner.role] : []),
        ...(chapter.series.owner?.userRoles.map((item) => item.role) ?? []),
        ...(chapter.series.creator?.user ? [chapter.series.creator.user.role] : []),
        ...(chapter.series.creator?.user?.userRoles.map((item) => item.role) ?? []),
      ]
      if (ownerRoles.includes(Role.FOUNDER) && !roles?.includes(Role.FOUNDER)) {
        return NextResponse.json(
          { success: false, message: 'Karya milik Founder hanya dapat dikelola Founder.' },
          { status: 403 }
        )
      }
    }

    const isVideo = data.mimeType === 'video/mp4' || data.mimeType === 'video/webm'
    const isGif = data.mimeType === 'image/gif'

    if (isGif && !['avatars', 'covers', 'cosmetics', 'banners'].includes(data.folder)) {
      return NextResponse.json(
        { success: false, message: 'GIF hanya diizinkan untuk avatar, cover, kosmetik, dan banner.' },
        { status: 400 }
      )
    }

    if (isVideo && data.folder !== 'posts') {
      return NextResponse.json(
        { success: false, message: 'Video hanya diizinkan untuk Story dan postingan.' },
        { status: 400 }
      )
    }

    const buffer = isVideo
      ? decodeVideo(data.file, data.mimeType)
      : decodeImage(
          data.file,
          data.mimeType,
          data.folder === 'proofs'
            ? PROOF_MAX_SIZE
            : data.folder === 'avatars'
              ? AVATAR_MAX_SIZE
            : data.folder === 'cosmetics'
              ? COSMETIC_MAX_SIZE
              : data.folder === 'chapters'
                ? CHAPTER_MAX_SIZE
                : MAX_FILE_SIZE
        )

    if (!buffer) {
      return NextResponse.json(
        {
          success: false,
          message: isVideo
            ? 'File video tidak valid. Gunakan MP4 atau WEBM dengan ukuran maksimal 3 MB.'
            : 'File gambar tidak valid atau formatnya tidak sesuai.',
        },
        { status: 400 }
      )
    }

    if (data.folder === 'chapters' && data.chapterId) {
      const stillAllowed = await db.$transaction(async (tx) => {
        const actor = await tx.user.findUnique({
          where: { id: user.id },
          select: {
            isBanned: true,
            role: true,
            userRoles: { select: { role: true } },
          },
        })
        if (!actor || actor.isBanned) return false

        const currentRoles = [
          actor.role,
          ...actor.userRoles.map((item) => item.role),
        ]
        const canManageAllNow = currentRoles.some((role) =>
          ['ADMIN', 'FOUNDER'].includes(role)
        )
        const canCreateNow = currentRoles.some((role) =>
          ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role)
        )
        if (!canCreateNow) return false

        const currentChapter = await tx.chapter.findFirst({
          where: {
            id: data.chapterId,
            ...(canManageAllNow
              ? {}
              : {
                  series: {
                    OR: [
                      { ownerId: user.id },
                      { creator: { is: { userId: user.id } } },
                    ],
                  },
                }),
          },
          select: {
            id: true,
            series: {
              select: {
                owner: { select: { role: true, userRoles: { select: { role: true } } } },
                creator: { select: { user: { select: { role: true, userRoles: { select: { role: true } } } } } },
              },
            },
          },
        })
        if (!currentChapter) return false
        const currentOwnerRoles = [
          ...(currentChapter.series.owner ? [currentChapter.series.owner.role] : []),
          ...(currentChapter.series.owner?.userRoles.map((item) => item.role) ?? []),
          ...(currentChapter.series.creator?.user ? [currentChapter.series.creator.user.role] : []),
          ...(currentChapter.series.creator?.user?.userRoles.map((item) => item.role) ?? []),
        ]
        return !currentOwnerRoles.includes(Role.FOUNDER) || currentRoles.includes(Role.FOUNDER)
      }, { isolationLevel: 'Serializable' })

      if (!stillAllowed) {
        return NextResponse.json(
          { success: false, message: 'Akses upload chapter sudah tidak tersedia.' },
          {
            status: 403,
            headers: { 'Cache-Control': 'private, no-store, max-age=0' },
          }
        )
      }
    }

    if (
      data.folder === 'avatars' ||
      data.folder === 'covers' ||
      data.folder === 'posts' ||
      data.folder === 'comments' ||
      data.folder === 'cosmetics' ||
      data.folder === 'banners'
    ) {
      const uploaded = await uploadToCloudinary(
        buffer,
        data.mimeType,
        data.folder,
        isVideo ? 'video' : 'image'
      )

      return NextResponse.json({
        success: true,
        data: {
          url: uploaded.url,
          storageKey: uploaded.publicId,
          fileName: data.fileName,
          mimeType: data.mimeType,
          size: buffer.length,
        },
      }, {
        headers: { 'Cache-Control': 'private, no-store, max-age=0' },
      })
    }

    const fileExt =
      data.mimeType === 'image/png'
        ? 'png'
        : data.mimeType === 'image/webp'
          ? 'webp'
          : 'jpg'

    const storageKey =
      data.folder === 'chapters'
        ? `chapters/${user.id}/${data.chapterId}/${randomUUID()}.${fileExt}`
        : `${data.folder}/${user.id}-${randomUUID()}.${fileExt}`

    const url = await getStorageProvider().upload(
      storageKey,
      buffer,
      data.mimeType
    )

    return NextResponse.json({
      success: true,
      data: {
        url,
        storageKey,
        fileName: data.fileName,
        mimeType: data.mimeType,
        size: buffer.length,
      },
    }, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    })
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        { success: false, message: 'Hak akses sedang diperbarui. Muat ulang lalu coba lagi.' },
        {
          status: 409,
          headers: { 'Cache-Control': 'private, no-store, max-age=0' },
        }
      )
    }
    console.error('POST /api/upload:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Upload gagal. Silakan coba lagi.',
      },
      { status: 500 }
    )
  }
  })
}}
    
