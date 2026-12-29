import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Role } from '@prisma/client'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'

export const dynamic = 'force-dynamic'
export const revalidate = 0

type CloudflareList<T> = {
  success: boolean
  result?: T
  errors?: Array<{ code?: number; message?: string }>
}

type ServiceStatus = 'connected' | 'not_configured' | 'error'

type ServiceResult = {
  status: ServiceStatus
  count: number | null
  items: unknown[]
  error?: string
}

async function cloudflareRequest<T>(path: string, token: string): Promise<CloudflareList<T>> {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })

  const payload = await response.json() as CloudflareList<T>
  if (!response.ok || !payload.success) {
    const message = payload.errors?.map((item) => item.message).filter(Boolean).join('; ')
      || `Cloudflare API returned HTTP ${response.status}`
    const error = new Error(message) as Error & { code?: number }
    error.code = payload.errors?.[0]?.code
    throw error
  }

  return payload
}

function toService<T>(
  result: PromiseSettledResult<CloudflareList<T>>,
  getItems: (value: T) => unknown[],
): ServiceResult {
  if (result.status === 'rejected') {
    const error = result.reason as Error & { code?: number }
    if (error.code === 10042) {
      return { status: 'not_configured', count: null, items: [] }
    }

    return {
      status: 'error',
      count: null,
      items: [],
      error: error instanceof Error ? error.message : 'Cloudflare API request failed',
    }
  }

  if (result.value.result === undefined) {
    return {
      status: 'error',
      count: null,
      items: [],
      error: 'Cloudflare API returned an incomplete response',
    }
  }

  const items = getItems(result.value.result)
  return { status: 'connected', count: items.length, items }
}

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id || session.user.isBanned) {
    return NextResponse.json({ success: false, error: 'UNAUTHORIZED' }, {
      status: 401,
      headers: { 'Cache-Control': 'private, no-store' },
    })
  }

  const actor = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      isBanned: true,
      role: true,
      userRoles: { select: { role: true } },
    },
  })

  const roles = new Set<Role>([
    ...(actor ? [actor.role] : []),
    ...(actor?.userRoles.map((item) => item.role) ?? []),
  ])

  if (!actor || actor.isBanned || !roles.has(Role.FOUNDER)) {
    return NextResponse.json({ success: false, error: 'FORBIDDEN' }, {
      status: 403,
      headers: { 'Cache-Control': 'private, no-store' },
    })
  }

  const token = process.env.CLOUDFLARE_API_TOKEN
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID

  if (!token || !accountId) {
    return NextResponse.json({
      success: true,
      configured: false,
      message: 'Cloudflare API belum dikonfigurasi untuk dashboard.',
      services: {
        workers: { status: 'not_configured', count: null, items: [] },
        pages: { status: 'not_configured', count: null, items: [] },
        r2: { status: 'not_configured', count: null, items: [] },
        hyperdrive: { status: 'not_configured', count: null, items: [] },
      },
      checkedAt: new Date().toISOString(),
    }, {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  }

  const base = `/accounts/${encodeURIComponent(accountId)}`
  const [workers, pages, r2, hyperdrive] = await Promise.allSettled([
    cloudflareRequest<Array<{
      id: string
      modified_on?: string
      last_deployed_from?: string
      usage_model?: string
      handlers?: string[]
    }>>(`${base}/workers/scripts`, token),
    cloudflareRequest<Array<{
      name: string
      production_branch?: string
      framework?: string
      latest_deployment?: { id?: string; created_on?: string; url?: string }
    }>>(`${base}/pages/projects`, token),
    cloudflareRequest<{ buckets: Array<{ name: string; creation_date?: string; storage_class?: string }> }>(`${base}/r2/buckets`, token),
    cloudflareRequest<Array<{ id: string; name: string; origin?: { host?: string } }>>(`${base}/hyperdrive/configs`, token),
  ])

  const workerService = toService(workers, (value) => value)
  const pagesService = toService(pages, (value) => value)
  const r2Service = toService(r2, (value) => value.buckets ?? [])
  const hyperdriveService = toService(hyperdrive, (value) => value)

  return NextResponse.json({
    success: true,
    configured: true,
    services: {
      workers: workerService,
      pages: pagesService,
      r2: r2Service,
      hyperdrive: hyperdriveService,
    },
    totals: {
      workers: workerService.count,
      pages: pagesService.count,
      buckets: r2Service.count,
      hyperdrive: hyperdriveService.count,
    },
    checkedAt: new Date().toISOString(),
  }, {
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
