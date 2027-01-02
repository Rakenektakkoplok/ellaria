import { getServerSession } from 'next-auth'
import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

export default async function FounderLayout({
  children,
}: {
  children: ReactNode
}) {
  return withRuntimePrisma(async (db) => {
  const session = await getServerSession(createAuthOptions(db))

  if (!session?.user?.id) redirect('/login')

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = user ? await isActiveUser(session.user.id, db) : false
  const roles = new Set([
    user?.role,
    ...(user?.userRoles.map((item) => item.role) ?? []),
  ])

  if (!user || user.isBanned || !active || !roles.has('FOUNDER')) {
    redirect('/')
  }

  return children
  })
}
