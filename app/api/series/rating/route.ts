
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { z } from 'zod'

const ratingSchema = z.object({
  seriesId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
})

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const { searchParams } = new URL(req.url)
    const seriesId = searchParams.get('seriesId')

    if (!seriesId) {
      return NextResponse.json(
        { success: false, message: 'seriesId diperlukan' },
        { status: 400 }
      )
    }

    const series = await db.series.findFirst({
      where: { id: seriesId, published: true, is18Plus: false },
      select: { id: true },
    })

    if (!series) {
      return NextResponse.json(
        { success: false, message: 'Series tidak ditemukan' },
        { status: 404 }
      )
    }

    const session = await getServerSession(createAuthOptions(db))

    const rows = await db.$queryRaw<
      Array<{
        average: number | null
        total: bigint
        myRating: number | null
      }>
    >`
      SELECT
        AVG("rating")::float AS average,
        COUNT(*)::bigint AS total,
        MAX(
          CASE
            WHEN "userId" = ${session?.user?.id ?? ''}
            THEN "rating"
            ELSE NULL
          END
        )::int AS "myRating"
      FROM "SeriesRating"
      WHERE "seriesId" = ${seriesId}
    `

    const result = rows[0]

    return NextResponse.json({
      success: true,
      data: {
        average: Number(result?.average ?? 0),
        total: Number(result?.total ?? 0),
        myRating: result?.myRating ?? null,
      },
    })
  } catch (error) {
    console.error('SERIES_RATING_GET_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal mengambil rating' },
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
        { success: false, message: 'Akun tidak dapat memberi rating' },
        { status: 403 }
      )
    }

    const body = ratingSchema.parse(await req.json())

    const series = await db.series.findFirst({
      where: {
        id: body.seriesId,
        published: true,
        is18Plus: false,
      },
      select: { id: true },
    })

    if (!series) {
      return NextResponse.json(
        { success: false, message: 'Series tidak ditemukan' },
        { status: 404 }
      )
    }

    await db.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO "SeriesRating"
          ("id", "userId", "seriesId", "rating", "createdAt", "updatedAt")
        VALUES (
          ${crypto.randomUUID()},
          ${session.user.id},
          ${body.seriesId},
          ${body.rating},
          CURRENT_TIMESTAMP,
          CURRENT_TIMESTAMP
        )
        ON CONFLICT ("userId", "seriesId")
        DO UPDATE SET
          "rating" = EXCLUDED."rating",
          "updatedAt" = CURRENT_TIMESTAMP
      `

      await tx.$executeRaw`
        UPDATE "Series"
        SET "rating" = COALESCE(
          (
            SELECT AVG("rating")::double precision
            FROM "SeriesRating"
            WHERE "seriesId" = ${body.seriesId}
          ),
          0
        )
        WHERE "id" = ${body.seriesId}
      `
    })

    const rows = await db.$queryRaw<
      Array<{ average: number | null; total: bigint }>
    >`
      SELECT
        AVG("rating")::float AS average,
        COUNT(*)::bigint AS total
      FROM "SeriesRating"
      WHERE "seriesId" = ${body.seriesId}
    `

    return NextResponse.json({
      success: true,
      message: 'Rating berhasil disimpan',
      data: {
        average: Number(rows[0]?.average ?? 0),
        total: Number(rows[0]?.total ?? 0),
        myRating: body.rating,
      },
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Rating harus berupa angka 1–5' },
        { status: 400 }
      )
    }

    console.error('SERIES_RATING_POST_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal menyimpan rating' },
      { status: 500 }
    )
  }
  })
}
    
