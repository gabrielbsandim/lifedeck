import { describe, expect, it, vi } from 'vitest'
import {
  ACCOUNT_ACTIVITY_LIMIT,
  makeListAccountActivity,
} from '@/use-cases/list-account-activity'

describe('listAccountActivity', () => {
  it('lists the newest events of the user, without their metadata', async () => {
    const listByUser = vi.fn().mockResolvedValue([
      {
        id: 'e-2',
        action: 'api_key.created',
        userId: 'user-1',
        metadata: { keyId: 'k-1' },
        requestId: 'req-9',
        occurredAt: new Date('2026-12-05T12:00:00.000Z'),
      },
      {
        id: 'e-1',
        action: 'auth.signed_in',
        userId: 'user-1',
        occurredAt: new Date('2026-12-04T08:30:00.000Z'),
      },
    ])
    const listAccountActivity = makeListAccountActivity({
      auditTrail: { listByUser },
    })

    const activity = await listAccountActivity('user-1')

    expect(listByUser).toHaveBeenCalledWith('user-1', ACCOUNT_ACTIVITY_LIMIT)
    expect(activity).toEqual([
      {
        id: 'e-2',
        action: 'api_key.created',
        occurredAt: '2026-12-05T12:00:00.000Z',
      },
      {
        id: 'e-1',
        action: 'auth.signed_in',
        occurredAt: '2026-12-04T08:30:00.000Z',
      },
    ])
  })
})
