import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { z } from 'zod'
import { isActiveUser } from '@/lib/users/is-active-user'

const schema = z.object({
  communityId: z.string().min(1),
})

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak tersedia atau dibatasi.' },
        { status: 403 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    const { communityId } = schema.parse(body)

    const community = await db.community.findFirst({
      where: {
        id: communityId,
        isActive: true,
      },
    })

    if (!community) {
      return NextResponse.json(
        {
          success: false,
          message: 'Komunitas tidak ditemukan',
        },
        { status: 404 }
      )
    }

    const existingMember =
      await db.communityMember.findUnique({
        where: {
          communityId_userId: {
            communityId,
            userId: session.user.id,
          },
        },
      })

    if (existingMember) {
      return NextResponse.json({
        success: true,
        joined: true,
        message: 'Kamu sudah bergabung',
      })
    }

    if (community.type === 'private') {
      return NextResponse.json(
        { success: false, message: 'Komunitas privat hanya dapat dimasuki melalui undangan.' },
        { status: 403 }
      )
    }

    await db.communityMember.create({
      data: {
        communityId,
        userId: session.user.id,
        role: 'MEMBER',
      },
    })

    return NextResponse.json({
      success: true,
      joined: true,
      message: 'Berhasil bergabung ke komunitas',
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          message: 'Community ID tidak valid',
        },
        { status: 400 }
      )
    }

    console.error('JOIN COMMUNITY ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal bergabung ke komunitas',
      },
      { status: 500 }
    )
  }
  })
}

export async function DELETE(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json({ success: false, message: 'Akun tidak tersedia atau dibatasi.' }, { status: 403 })
    }

    const { searchParams } = new URL(req.url)
    const communityId = searchParams.get('communityId')

    if (!communityId) {
      return NextResponse.json(
        {
          success: false,
          message: 'Community ID diperlukan',
        },
        { status: 400 }
      )
    }

    const membership =
      await db.communityMember.findUnique({
        where: {
          communityId_userId: {
            communityId,
            userId: session.user.id,
          },
        },
      })

    if (!membership) {
      return NextResponse.json(
        {
          success: false,
          message: 'Kamu bukan anggota komunitas ini',
        },
        { status: 404 }
      )
    }

    if (membership.role === 'OWNER') {
      return NextResponse.json(
        {
          success: false,
          message:
            'Owner tidak dapat keluar. Pindahkan kepemilikan terlebih dahulu.',
        },
        { status: 400 }
      )
    }

    const removal = await db.communityMember.deleteMany({
      where: { id: membership.id, role: { not: 'OWNER' } },
    })
    if (removal.count === 0) {
      return NextResponse.json(
        { success: false, message: 'Kepemilikan komunitas berubah. Muat ulang sebelum mencoba lagi.' },
        { status: 409 }
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Berhasil keluar dari komunitas',
    })
  } catch (error) {
    console.error('LEAVE COMMUNITY ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal keluar dari komunitas',
      },
      { status: 500 }
    )
  }
  })
}
