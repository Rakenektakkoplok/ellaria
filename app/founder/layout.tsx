import { getServerSession } from 'next-auth'
import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'

export default async function FounderLayout({
  children,
}: {
  children: ReactNode
}) {
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) redirect('/login')

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = user ? await isActiveUser(session.user.id) : false
  const roles = new Set([
    user?.role,
    ...(user?.userRoles.map((item) => item.role) ?? []),
  ])

  if (!user || user.isBanned || !active || !roles.has('FOUNDER')) {
    redirect('/')
  }

  return children
}
