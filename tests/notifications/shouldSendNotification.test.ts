import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '@/lib/db/prisma'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'

vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    siteSetting: {
      findUnique: vi.fn(),
    },
  },
}))

const findUnique = vi.mocked(prisma.siteSetting.findUnique)

describe('shouldSendNotification', () => {
  beforeEach(() => {
    findUnique.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns false for notification types without a category', async () => {
    await expect(shouldSendNotification('user-1', 'UNKNOWN_TYPE')).resolves.toBe(false)
    expect(findUnique).not.toHaveBeenCalled()
  })

  it('returns false when no saved preferences exist', async () => {
    findUnique.mockResolvedValue(null)

    await expect(shouldSendNotification('user-1', 'FOLLOW')).resolves.toBe(false)
    expect(findUnique).toHaveBeenCalledWith({
      where: { key: 'notification_preferences:user-1' },
      select: { value: true },
    })
  })

  it('requires the global notification preference to be enabled', async () => {
    findUnique.mockResolvedValue({
      value: { enabled: false, categories: { communityActivity: true } },
    } as never)

    await expect(shouldSendNotification('user-1', 'FOLLOW')).resolves.toBe(false)
  })

  it('sends only when the matching category is explicitly enabled', async () => {
    findUnique.mockResolvedValue({
      value: { enabled: true, categories: { communityActivity: true } },
    } as never)

    await expect(shouldSendNotification('user-1', 'FOLLOW')).resolves.toBe(true)
    await expect(shouldSendNotification('user-1', 'COMMENT')).resolves.toBe(false)
  })

  it('fails closed when preference storage throws', async () => {
    const error = new Error('database unavailable')
    findUnique.mockRejectedValue(error)
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    await expect(shouldSendNotification('user-1', 'FOLLOW')).resolves.toBe(false)
    expect(log).toHaveBeenCalledWith('NOTIFICATION PREFERENCE CHECK ERROR:', error)
  })
})
