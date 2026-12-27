'use client'

import { useEffect, useRef } from 'react'
import { SessionProvider, signOut, useSession } from 'next-auth/react'

function SessionInvalidationGuard() {
  const { data: session, status } = useSession()
  const signingOut = useRef(false)

  useEffect(() => {
    if (status !== 'authenticated' || session?.user?.id !== '' || signingOut.current) return
    signingOut.current = true
    void signOut({ callbackUrl: '/login?sessionExpired=1' })
  }, [session?.user?.id, status])

  return null
}

export function Providers({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <SessionProvider>
      <SessionInvalidationGuard />
      {children}
    </SessionProvider>
  )
}
