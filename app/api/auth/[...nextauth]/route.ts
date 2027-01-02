import NextAuth from 'next-auth'
import type { PrismaClient } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { createAuthOptions } from '@/lib/auth/auth'

/**
 * Build a NextAuth handler around the database client selected by the caller.
 * Vercel keeps the existing warm-instance singleton; request-bound runtimes
 * can supply their own client without capturing it in this module.
 */
export function createAuthHandler(db: PrismaClient) {
  return NextAuth(createAuthOptions(db))
}

const handler = createAuthHandler(prisma)

export {
  handler as GET,
  handler as POST,
}
