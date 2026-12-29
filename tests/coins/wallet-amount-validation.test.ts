import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '@/lib/db/prisma'
import {
  addCoins,
  addCoinsInTransaction,
  refundCoins,
  removeCoins,
  transferCoins,
} from '@/lib/coins/wallet.service'

vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}))

const transaction = vi.mocked(prisma.$transaction)
const invalidAmounts = [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]

describe('Coin wallet amount validation', () => {
  beforeEach(() => {
    transaction.mockReset()
  })

  it.each(invalidAmounts)('rejects invalid add amount: %s before opening a transaction', async (amount) => {
    await expect(addCoins('user-1', amount)).rejects.toThrow('Jumlah coin tidak valid')
    expect(transaction).not.toHaveBeenCalled()
  })

  it.each(invalidAmounts)('rejects invalid remove amount: %s before opening a transaction', async (amount) => {
    await expect(removeCoins('user-1', amount)).rejects.toThrow('Jumlah coin tidak valid')
    expect(transaction).not.toHaveBeenCalled()
  })

  it.each(invalidAmounts)('rejects invalid transfer amount: %s before opening a transaction', async (amount) => {
    await expect(transferCoins('user-1', amount)).rejects.toThrow('Jumlah coin tidak valid')
    expect(transaction).not.toHaveBeenCalled()
  })

  it.each(invalidAmounts)('rejects invalid refund amount: %s before opening a transaction', async (amount) => {
    await expect(refundCoins('user-1', amount)).rejects.toThrow('Jumlah coin tidak valid')
    expect(transaction).not.toHaveBeenCalled()
  })

  it.each(invalidAmounts)('rejects invalid transactional add amount: %s before using the transaction', async (amount) => {
    await expect(addCoinsInTransaction({} as never, 'user-1', amount)).rejects.toThrow('Jumlah coin tidak valid')
  })
})
