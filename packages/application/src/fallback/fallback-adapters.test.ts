import { describe, expect, it } from 'vitest'
import { InMemoryConversationStore } from '@/fallback/in-memory-conversation-store'
import {
  InMemoryPairingGuessLimiter,
  MAX_PAIRING_MISSES,
} from '@/fallback/in-memory-pairing-guess-limiter'
import { InMemoryPendingActionStore } from '@/fallback/in-memory-pending-action-store'
import { InMemoryTurnLock } from '@/fallback/in-memory-turn-lock'

describe('InMemoryConversationStore', () => {
  it('appends per user and hands back a copy', async () => {
    const store = new InMemoryConversationStore()
    await store.append('ana', [{ role: 'user', content: 'hi' }])
    await store.append('ana', [{ role: 'assistant', content: 'hello' }])

    const loaded = await store.load('ana')
    loaded.pop()

    expect(await store.load('ana')).toHaveLength(2)
    expect(await store.load('bia')).toEqual([])
  })

  it('clears one user only', async () => {
    const store = new InMemoryConversationStore()
    await store.append('ana', [{ role: 'user', content: 'hi' }])
    await store.append('bia', [{ role: 'user', content: 'oi' }])

    await store.clear('ana')

    expect(await store.load('ana')).toEqual([])
    expect(await store.load('bia')).toHaveLength(1)
  })
})

describe('InMemoryPairingGuessLimiter', () => {
  it('blocks an address at the miss limit and no other', async () => {
    const limiter = new InMemoryPairingGuessLimiter()
    for (let miss = 1; miss < MAX_PAIRING_MISSES; miss += 1) {
      await limiter.recordMiss('+5511999')
    }
    expect(await limiter.isBlocked('+5511999')).toBe(false)

    await limiter.recordMiss('+5511999')

    expect(await limiter.isBlocked('+5511999')).toBe(true)
    expect(await limiter.isBlocked('+5511888')).toBe(false)
  })
})

describe('InMemoryPendingActionStore', () => {
  const action = {
    userId: 'ana',
    key: 'delete_task:1',
    turnId: 'turn-1',
    expiresAt: new Date('2026-01-01T00:05:00Z'),
  }

  it('keeps an action under its user and key', async () => {
    const store = new InMemoryPendingActionStore()
    await store.save(action)

    expect(await store.find('ana', 'delete_task:1')).toEqual(action)
    expect(await store.find('bia', 'delete_task:1')).toBeNull()
    expect(await store.find('ana', 'delete_task:2')).toBeNull()
  })

  it('forgets a deleted action', async () => {
    const store = new InMemoryPendingActionStore()
    await store.save(action)

    await store.delete('ana', 'delete_task:1')

    expect(await store.find('ana', 'delete_task:1')).toBeNull()
  })
})

describe('InMemoryTurnLock', () => {
  it('makes the second turn of a user wait for the first', async () => {
    const lock = new InMemoryTurnLock()
    const order: string[] = []
    const releaseFirst = await lock.acquire('ana')

    const second = lock.acquire('ana').then(async release => {
      order.push('second')
      await release()
    })
    await Promise.resolve()
    order.push('first')
    await releaseFirst()
    await second

    expect(order).toEqual(['first', 'second'])
  })

  it('does not hold up another user, and frees the slot when idle', async () => {
    const lock = new InMemoryTurnLock()
    const releaseAna = await lock.acquire('ana')
    const releaseBia = await lock.acquire('bia')
    await releaseBia()
    await releaseAna()

    const again = await lock.acquire('ana')
    await again()
    expect(typeof again).toBe('function')
  })
})
