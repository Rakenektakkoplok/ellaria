import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { z } from 'zod'
import { isActiveUser } from '@/lib/users/is-active-user'

const createSchema = z.object({
  name: z.string().min(2).max(50),
  description: z.string().max(500).optional(),
  type: z.enum(['global', 'group', 'private']).default('group'),
  avatar: z.string().url().optional(),
})

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    // Ensure the official Global Chat exists without requiring a manual
    // Founder setup step. Creation is idempotent for normal requests.
    const session = await getServerSession(createAuthOptions(db))
    if (session?.user?.id) {
      if (!(await isActiveUser(session.user.id, db))) {
        return NextResponse.json(
          { success: false, message: 'Akun tidak tersedia atau dibatasi.' },
          { status: 403 }
        )
      }

      const globalRoom = await db.$transaction(async (tx) => {
        // Serialize first-time creation so simultaneous visitors cannot
        // create duplicate official Global Chat rooms.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('ellaria-global-community')) IS NULL AS locked`

        const existingRoom = await tx.community.findFirst({
          where: { type: 'global', isActive: true },
        })

        if (existingRoom) return existingRoom

        return tx.community.create({
          data: {
            name: 'Global Chat',
            description: 'Ruang obrolan resmi komunitas Ellaria.',
            type: 'global',
          },
        })
      })

      await db.communityMember.upsert({
        where: {
          communityId_userId: {
            communityId: globalRoom.id,
            userId: session.user.id,
          },
        },
        update: {},
        create: {
          communityId: globalRoom.id,
          userId: session.user.id,
          role: 'MEMBER',
        },
      })
    }

    const currentUser = session?.user?.id
      ? await db.user.findUnique({
          where: { id: session.user.id },
          select: {
            role: true,
            userRoles: { select: { role: true } },
          },
        })
      : null
    const currentRoles = currentUser
      ? [currentUser.role, ...currentUser.userRoles.map((item) => item.role)]
      : []
    const canViewAllCommunities = currentRoles.some((role) =>
      ['ADMIN', 'FOUNDER'].includes(role)
    )

    const communities = await db.community.findMany({
      where: {
        isActive: true,
        OR: [
          { type: { not: 'private' } },
          ...(session?.user?.id
            ? [{ members: { some: { userId: session.user.id } } }]
            : []),
          ...(canViewAllCommunities ? [{ type: 'private' }] : []),
        ],
      },
      include: {
        members: session?.user?.id
          ? { where: { userId: session.user.id }, select: { role: true } }
          : { where: { id: '__no_member__' }, select: { role: true } },
        _count: {
          select: {
            members: true,
            messages: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    const communitiesWithMembership = communities.map(({ members, ...community }) => ({
      ...community,
      currentUserRole: members[0]?.role ?? null,
    }))

    return NextResponse.json(
      { success: true, communities: communitiesWithMembership },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  } catch (error) {
    console.error('GET COMMUNITY ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal mengambil komunitas' },
      { status: 500 }
    )
  }
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat membuat komunitas.' },
        { status: 403 }
      )
    }

    let body: unknown
    try { body = await req.json() } catch { return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 }) }
    const data = createSchema.parse(body)

    // Global Chat adalah ruang resmi Ellaria: hanya ADMIN/FOUNDER
    // yang boleh membuatnya, dan endpoint ini tidak membuat duplikat.
    if (data.type === 'global') {
      const currentUser = await db.user.findUnique({
        where: { id: session.user.id },
        select: {
          role: true,
          userRoles: { select: { role: true } },
        },
      })
      const roles = currentUser
        ? [currentUser.role, ...currentUser.userRoles.map((item) => item.role)]
        : []
      const canManageGlobal = roles.some((role) => ['ADMIN', 'FOUNDER'].includes(role))

      if (!canManageGlobal) {
        return NextResponse.json(
          { success: false, message: 'Hanya ADMIN atau FOUNDER yang dapat menyiapkan Global Chat.' },
          { status: 403 }
        )
      }

      const existingGlobal = await db.community.findFirst({
        where: { type: 'global', isActive: true },
        include: {
          _count: {
            select: { members: true, messages: true },
          },
        },
      })

      if (existingGlobal) {
        return NextResponse.json({
          success: true,
          alreadyExists: true,
          message: 'Global Chat sudah tersedia. Tidak dibuat ruang duplikat.',
          community: existingGlobal,
        })
      }
    }

    const community = await db.community.create({
      data: {
        name: data.name,
        description: data.description,
        type: data.type,
        avatar: data.avatar,
        members: {
          create: {
            userId: session.user.id,
            role: 'OWNER',
          },
        },
      },
      include: {
        members: true,
        _count: {
          select: { members: true, messages: true },
        },
      },
    })

    return NextResponse.json(
      {
        success: true,
        message: data.type === 'global' ? 'Global Chat berhasil disiapkan.' : 'Komunitas berhasil dibuat',
        community,
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          message: 'Data komunitas tidak valid',
          errors: error.flatten(),
        },
        { status: 400 }
      )
    }

    console.error('CREATE COMMUNITY ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal membuat komunitas' },
      { status: 500 }
    )
  }
  })
}
