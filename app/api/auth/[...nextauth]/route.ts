import NextAuth from 'next-auth'
import type { PrismaClient } from '@prisma/client'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { createAuthOptions } from '@/lib/auth/auth'

function createAuthHandler(db: PrismaClient) {
  return NextAuth(createAuthOptions(db))
}

type AuthHandler = ReturnType<typeof createAuthHandler>
type AuthRequest = Parameters<AuthHandler>[0]
type AuthContext = Parameters<AuthHandler>[1]

export async function GET(request: AuthRequest, context: AuthContext): Promise<Response> {
  return withRuntimePrisma(async (db) => {
    const response = await createAuthHandler(db)(request, context)
    return response as Response
  })
}

export async function POST(request: AuthRequest, context: AuthContext): Promise<Response> {
  return withRuntimePrisma(async (db) => {
    const response = await createAuthHandler(db)(request, context)
    return response as Response
  })
}
