import type { Prisma, PrismaClient } from '@prisma/client'

async function withAuditDatabase<T>(db: PrismaClient | undefined, operation: (client: PrismaClient) => Promise<T>): Promise<T> {
  if (db) return operation(db)
  const { withRuntimePrisma } = await import('@/lib/db/cloudflare')
  return withRuntimePrisma(operation)
}

export class AuditService {
  static async log(
    userId: string,
    action: string,
    targetId?: string,
    targetType?: string,
    details?: Prisma.InputJsonValue,
    ipAddress?: string,
    userAgent?: string,
    db?: PrismaClient | Prisma.TransactionClient
  ) {
    const write = async (client: PrismaClient | Prisma.TransactionClient) => {
      try {
        await client.auditLog.create({
          data: { userId, action, targetId, targetType, details, ipAddress, userAgent },
        })
      } catch (error) {
        console.error('Audit log failed:', error)
      }
    }
    if (db) return write(db)
    return withAuditDatabase(undefined, write)
  }

  static async getLogs(
    page = 1,
    limit = 50,
    userId?: string,
    action?: string,
    db?: PrismaClient | Prisma.TransactionClient
  ) {
    const read = async (client: PrismaClient | Prisma.TransactionClient) => {
      const where: Prisma.AuditLogWhereInput = {}
      if (userId) where.userId = userId
      if (action) where.action = action
      const [logs, total] = await Promise.all([
        client.auditLog.findMany({
          where,
          include: { user: { select: { id: true, username: true, avatar: true } } },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
        client.auditLog.count({ where }),
      ])
      return { logs, pagination: { page, limit, total, pages: Math.ceil(total / limit) } }
    }
    if (db) return read(db)
    return withAuditDatabase(undefined, read)
  }
}
