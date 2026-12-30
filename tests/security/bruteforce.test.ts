import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '@/lib/db/prisma'
import { BruteForceProtection } from '@/lib/security/bruteforce'

vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}))

const transaction = vi.mocked(prisma.$transaction)
const queryRaw = vi.fn()
const count = vi.fn()
const create = vi.fn()
const deleteMany = vi.fn()

const tx = {
  $queryRaw: queryRaw,
  loginAttempt: { count, create, deleteMany },
}

describe('Brute-force protection', () => {
  beforeEach(() => {
    transaction.mockReset()
    queryRaw.mockReset()
    count.mockReset()
    create.mockReset()
    deleteMany.mockReset()
    transaction.mockImplementation((async (callback: unknown) =>
      (callback as (value: typeof tx) => Promise<unknown>)(tx)
    ) as never)
    queryRaw.mockResolvedValue([])
    create.mockResolvedValue({ id: 'attempt-1' })
    deleteMany.mockResolvedValue({ count: 1 })
  })

  it('serializes attempts and records an allowed attempt', async () => {
    count.mockResolvedValue(4)

    await expect(BruteForceProtection.consumeAttempt('user@example.com:127.0.0.1', '127.0.0.1')).resolves.toBe(true)

    expect(transaction).toHaveBeenCalledTimes(1)
    expect(queryRaw).toHaveBeenCalledTimes(1)
    expect(count).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledWith({
      data: { identifier: 'user@example.com:127.0.0.1', ipAddress: '127.0.0.1' },
    })
  })

  it('blocks once the rolling window reaches the limit', async () => {
    count.mockResolvedValue(5)

    await expect(BruteForceProtection.consumeAttempt('user@example.com:127.0.0.1')).resolves.toBe(false)

    expect(queryRaw).toHaveBeenCalledTimes(1)
    expect(count).toHaveBeenCalledTimes(1)
    expect(create).not.toHaveBeenCalled()
  })

  it('clears attempts under the same transaction lock after successful authentication', async () => {
    await expect(BruteForceProtection.recordAttempt('user@example.com:127.0.0.1', true)).resolves.toBeUndefined()

    expect(transaction).toHaveBeenCalledTimes(1)
    expect(queryRaw).toHaveBeenCalledTimes(1)
    expect(deleteMany).toHaveBeenCalledWith({
      where: { identifier: 'user@example.com:127.0.0.1' },
    })
  })

  it('routes legacy failed-attempt writes through the atomic limiter', async () => {
    count.mockResolvedValue(0)

    await expect(BruteForceProtection.recordAttempt('user@example.com:127.0.0.1', false)).resolves.toBeUndefined()

    expect(transaction).toHaveBeenCalledTimes(1)
    expect(queryRaw).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('does not create an attempt if the database transaction fails', async () => {
    transaction.mockRejectedValueOnce(new Error('database unavailable'))

    await expect(BruteForceProtection.consumeAttempt('user@example.com:127.0.0.1')).rejects.toThrow('database unavailable')

    expect(create).not.toHaveBeenCalled()
  })
})
