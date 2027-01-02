
import type { Prisma, PrismaClient, TransactionType } from '@prisma/client'

async function withWalletDatabase<T>(db: PrismaClient | undefined, operation: (client: PrismaClient) => Promise<T>): Promise<T> {
  if (db) return operation(db)
  const { withRuntimePrisma } = await import('@/lib/db/cloudflare')
  return withRuntimePrisma(operation)
}

function validateAmount(amount: number) {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error('Jumlah coin tidak valid')
  }
}

export async function getWallet(userId: string, db?: PrismaClient | Prisma.TransactionClient) {
  const read = (client: PrismaClient | Prisma.TransactionClient) => client.coinWallet.upsert({
    where: { userId },
    create: {
      userId,
      balance: 0,
    },
    update: {},
  })
  if (db) return read(db)
  return withWalletDatabase(undefined, (client) => read(client))
}

export async function hasUnlimitedCoins(userId: string, db?: PrismaClient | Prisma.TransactionClient) {
  const read = (client: PrismaClient | Prisma.TransactionClient) => client.user.findUnique({
    where: { id: userId },
    select: { role: true, userRoles: { select: { role: true } } },
  })
  const user = db ? await read(db) : await withWalletDatabase(undefined, read)
  return Boolean(user && (user.role === 'FOUNDER' || user.userRoles.some((item) => item.role === 'FOUNDER')))
}

export async function getCoinBalance(userId: string, db?: PrismaClient | Prisma.TransactionClient) {
  const wallet = await getWallet(userId, db)
  return wallet.balance
}

export async function addCoins(
  userId: string,
  amount: number,
  type: TransactionType = 'BONUS',
  description?: string,
  referenceId?: string,
  db?: PrismaClient
) {
  validateAmount(amount)

  return withWalletDatabase(db, (client) => client.$transaction(async (tx) => {
    await tx.coinWallet.upsert({
      where: { userId },
      create: { userId, balance: 0 },
      update: {},
    })

    const updatedWallet = await tx.coinWallet.update({
      where: { userId },
      data: {
        balance: { increment: amount },
      },
    })

    await tx.user.update({
      where: { id: userId },
      data: {
        coins: { increment: amount },
      },
    })

    await tx.coinTransaction.create({
      data: {
        userId,
        type,
        amount,
        balance: updatedWallet.balance,
        description,
        referenceId,
      },
    })

    return updatedWallet
  }))
}

export async function removeCoins(
  userId: string,
  amount: number,
  type: TransactionType = 'PURCHASE',
  description?: string,
  referenceId?: string,
  db?: PrismaClient
) {
  validateAmount(amount)

  return withWalletDatabase(db, (client) => client.$transaction(async (tx) => {
    const account = await tx.user.findUnique({
      where: { id: userId },
      select: { role: true, userRoles: { select: { role: true } } },
    })
    const isFounder = Boolean(account && (account.role === 'FOUNDER' || account.userRoles.some((item) => item.role === 'FOUNDER')))

    if (isFounder) {
      const wallet = await tx.coinWallet.upsert({
        where: { userId },
        create: { userId, balance: 0 },
        update: {},
      })
      await tx.coinTransaction.create({
        data: {
          userId,
          type,
          // Founder usage is unlimited; record the activity without pretending
          // that spendable wallet Coins were deducted.
          amount: 0,
          balance: wallet.balance,
          description: description ? 'Founder unlimited: ' + description : 'Founder unlimited Coin usage',
          referenceId,
        },
      })
      return wallet
    }

    const updated = await tx.coinWallet.updateMany({
      where: {
        userId,
        balance: { gte: amount },
      },
      data: {
        balance: { decrement: amount },
      },
    })

    if (updated.count !== 1) {
      throw new Error('Coin tidak cukup atau wallet tidak ditemukan')
    }

    const wallet = await tx.coinWallet.findUnique({
      where: { userId },
      select: { balance: true },
    })

    if (!wallet) {
      throw new Error('Wallet tidak ditemukan')
    }

    await tx.user.update({
      where: { id: userId },
      data: {
        coins: { decrement: amount },
      },
    })

    await tx.coinTransaction.create({
      data: {
        userId,
        type,
        amount: -amount,
        balance: wallet.balance,
        description,
        referenceId,
      },
    })

    return wallet
  }))
}

export async function transferCoins(
  userId: string,
  amount: number,
  description?: string,
  referenceId?: string,
  db?: PrismaClient
) {
  return removeCoins(
    userId,
    amount,
    'PURCHASE',
    description,
    referenceId,
    db
  )
}

export async function refundCoins(
  userId: string,
  amount: number,
  description?: string,
  referenceId?: string,
  db?: PrismaClient
) {
  return addCoins(
    userId,
    amount,
    'REFUND',
    description,
    referenceId,
    db
  )
}

export async function addCoinsInTransaction(
  tx: Prisma.TransactionClient,
  userId: string,
  amount: number,
  type: TransactionType = 'BONUS',
  referenceId?: string,
  description?: string
) {
  validateAmount(amount)

  await tx.coinWallet.upsert({
    where: { userId },
    create: { userId, balance: 0 },
    update: {},
  })

  const updatedWallet = await tx.coinWallet.update({
    where: { userId },
    data: {
      balance: { increment: amount },
    },
  })

  await tx.user.update({
    where: { id: userId },
    data: {
      coins: { increment: amount },
    },
  })

  await tx.coinTransaction.create({
    data: {
      userId,
      type,
      amount,
      balance: updatedWallet.balance,
      description,
      referenceId,
    },
  })

  return updatedWallet.balance
}

const WalletService = {
  getWallet,
  getCoinBalance,
  hasUnlimitedCoins,
  addCoins,
  removeCoins,
  transferCoins,
  refundCoins,
  addCoinsInTransaction,
}

export { WalletService }

export default WalletService
    
