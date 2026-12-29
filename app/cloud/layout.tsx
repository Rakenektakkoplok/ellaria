import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { Role } from '@prisma/client'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'

export default async function CloudDashboardLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect('/login')

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      isBanned: true,
      role: true,
      userRoles: { select: { role: true } },
    },
  })

  const roles = new Set<Role>([
    ...(user ? [user.role] : []),
    ...(user?.userRoles.map((item) => item.role) ?? []),
  ])

  if (!user || user.isBanned || !roles.has(Role.FOUNDER)) redirect('/')

  return <>{children}</>
}
