import type { DefaultSession } from 'next-auth'
import type { Role } from '@prisma/client'

declare module 'next-auth' {
  interface Session {
    sessionInvalid?: boolean
    user: {
      id: string
      username: string
      role: Role
      roles?: Role[]
      avatar?: string | null
      coins?: number
      exp?: number
      level?: number
      isBanned?: boolean
    } & DefaultSession['user']
  }

  interface User {
    id: string
    username: string
    role: Role
    roles?: Role[]
    avatar?: string | null
    coins?: number
    exp?: number
    level?: number
    isBanned?: boolean
    sessionVersion?: number
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string
    username: string
    role: Role
    roles?: Role[]
    avatar?: string | null
    coins?: number
    userExp?: number
    level?: number
    isBanned?: boolean
    sessionVersion?: number
    sessionInvalid?: boolean
  }
}
