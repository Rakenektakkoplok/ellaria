import { PrismaAdapter } from '@auth/prisma-adapter'
import type { Adapter } from 'next-auth/adapters'
import type { NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import type { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { BruteForceProtection } from '@/lib/security/bruteforce'

async function withAuthDatabase<T>(
  db: PrismaClient | undefined,
  operation: (client: PrismaClient) => Promise<T>,
): Promise<T> {
  if (db) return operation(db)
  const { withRuntimePrisma } = await import('@/lib/db/cloudflare')
  return withRuntimePrisma(operation)
}

export function createAuthOptions(db?: PrismaClient): NextAuthOptions {
  return {
    ...(db ? { adapter: PrismaAdapter(db) as unknown as Adapter } : {}),
    session: { strategy: 'jwt' },
    pages: { signIn: '/login', error: '/login' },
    providers: [
      CredentialsProvider({
        name: 'credentials',
        credentials: {
          email: { label: 'Email', type: 'email' },
          password: { label: 'Password', type: 'password' },
        },
        async authorize(credentials, request) {
          if (!credentials?.email || !credentials?.password) {
            throw new Error('Email dan password diperlukan')
          }

          return withAuthDatabase(db, async (client) => {
            const normalizedEmail = credentials.email.toLowerCase().trim()
            const forwardedFor = request.headers?.['x-forwarded-for']
            const clientIp =
              request.headers?.['cf-connecting-ip'] ||
              request.headers?.['x-real-ip'] ||
              (typeof forwardedFor === 'string' ? forwardedFor.split(',')[0]?.trim() : '') ||
              'unknown'
            const attemptIdentifier = `${normalizedEmail}:${clientIp}`

            const canAttempt = await BruteForceProtection.consumeAttempt(
              attemptIdentifier,
              clientIp,
              client,
            )
            if (!canAttempt) {
              throw new Error('Terlalu banyak percobaan login. Silakan coba lagi dalam 15 menit.')
            }

            const user = await client.user.findUnique({
              where: { email: normalizedEmail },
              include: { userRoles: { select: { role: true } } },
            })

            if (!user) throw new Error('Email atau password salah')
            if (user.isBanned) throw new Error('Akun Anda telah diblokir')
            if (!user.passwordHash) throw new Error('Akun belum memiliki password')

            const validPassword = await bcrypt.compare(credentials.password, user.passwordHash)
            if (!validPassword) throw new Error('Email atau password salah')

            await BruteForceProtection.recordAttempt(attemptIdentifier, true, client)
            await client.user.update({
              where: { id: user.id },
              data: { lastActiveAt: new Date() },
            })

            const roles = Array.from(new Set([user.role, ...user.userRoles.map((item) => item.role)]))
            return {
              id: user.id,
              email: user.email,
              username: user.username,
              role: user.role,
              roles,
              avatar: user.avatar,
              coins: user.coins,
              exp: user.exp,
              level: user.level,
              isBanned: user.isBanned,
              sessionVersion: user.sessionVersion,
            }
          })
        },
      }),
    ],
    callbacks: {
      async jwt({ token, user }) {
        if (user) {
          if ('id' in user) token.id = user.id
          if ('username' in user) token.username = user.username
          if ('role' in user) token.role = user.role
          if ('roles' in user && user.roles) token.roles = user.roles
          if ('avatar' in user) token.avatar = user.avatar
          if ('coins' in user) token.coins = user.coins
          if ('exp' in user) token.userExp = user.exp
          if ('level' in user) token.level = user.level
          if ('isBanned' in user) token.isBanned = user.isBanned
          if ('sessionVersion' in user) token.sessionVersion = user.sessionVersion
        }

        const userId = typeof token.id === 'string' ? token.id : token.sub
        if (userId) {
          return withAuthDatabase(db, async (client) => {
            const currentUser = await client.user.findUnique({
              where: { id: userId },
              select: {
                username: true,
                avatar: true,
                role: true,
                coins: true,
                exp: true,
                level: true,
                isBanned: true,
                sessionVersion: true,
                userRoles: { select: { role: true } },
              },
            })

            if (!currentUser || (typeof token.sessionVersion === 'number' && token.sessionVersion !== currentUser.sessionVersion)) {
              token.id = ''
              token.sub = ''
              token.sessionInvalid = true
              return token
            }

            token.sessionVersion = currentUser.sessionVersion
            token.username = currentUser.username
            token.avatar = currentUser.avatar
            token.role = currentUser.role
            token.roles = Array.from(new Set([currentUser.role, ...currentUser.userRoles.map((item) => item.role)]))
            token.coins = currentUser.coins
            token.userExp = currentUser.exp
            token.level = currentUser.level
            token.isBanned = currentUser.isBanned
            return token
          })
        }
        return token
      },
      async session({ session, token }) {
        if (session.user) {
          session.user.id = token.sessionInvalid ? '' : (token.id as string)
          session.user.username = token.username as string
          session.user.role = token.role as import('@prisma/client').Role
          session.user.roles = (token.roles as import('@prisma/client').Role[] | undefined) ?? [token.role as import('@prisma/client').Role]
          session.user.avatar = token.avatar as string | null
          session.user.coins = token.coins as number
          session.user.exp = token.userExp as number
          session.user.level = token.level as number
          session.user.isBanned = token.isBanned as boolean
        }
        return session
      },
    },
    secret: process.env.NEXTAUTH_SECRET,
  }
}

// Credentials/JWT sessions do not need the Prisma adapter. Database access in
// callbacks resolves the runtime client lazily, avoiding a Node singleton import
// in Cloudflare modules that only need to read the current session.
export const authOptions = createAuthOptions()
