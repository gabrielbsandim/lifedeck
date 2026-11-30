import { describe, expect, it } from 'vitest'
import { VideoConnection } from '@/entities/video-connection'
import { ValidationError } from '@/shared/domain-error'
import { asEntityId } from '@/shared/id'

const NOW = new Date('2026-11-29T12:00:00.000Z')
const LATER = new Date('2026-11-29T13:00:00.000Z')
const OWNER = asEntityId('11111111-0000-4000-8000-0000000000a1')

function connection() {
  return VideoConnection.create({
    id: asEntityId('11111111-0000-4000-8000-000000000001'),
    ownerId: OWNER,
    provider: 'zoom',
    externalAccountId: 'zoom-user-1',
    accountEmail: 'ana@example.com',
    accessToken: 'access-1',
    refreshToken: 'refresh-1',
    tokenExpiresAt: LATER,
    now: NOW,
  })
}

describe('VideoConnection', () => {
  it('exposes what it was created with', () => {
    const created = connection()
    expect([
      created.provider,
      created.externalAccountId,
      created.accountEmail,
      created.accessToken,
      created.refreshToken,
      created.ownerId,
    ]).toEqual([
      'zoom',
      'zoom-user-1',
      'ana@example.com',
      'access-1',
      'refresh-1',
      OWNER,
    ])
    expect(created.isOwnedBy(OWNER)).toBe(true)
    expect(VideoConnection.restore(created.toJSON()).toJSON()).toEqual(
      created.toJSON(),
    )
  })

  it('rejects empty credentials', () => {
    expect(() =>
      VideoConnection.create({
        ...connection().toJSON(),
        accessToken: ' ',
        now: NOW,
      }),
    ).toThrow(ValidationError)
  })

  it('needs a refresh a minute before the token expires', () => {
    const created = connection()
    expect(created.needsRefresh(NOW)).toBe(false)
    expect(created.needsRefresh(new Date(LATER.getTime() - 30_000))).toBe(true)
  })

  it('keeps the rotated refresh token and the old email when none comes back', () => {
    const created = connection()
    created.replaceTokens(
      { accessToken: 'access-2', refreshToken: 'refresh-2', expiresAt: LATER },
      LATER,
    )
    expect(created.toJSON()).toMatchObject({
      accessToken: 'access-2',
      refreshToken: 'refresh-2',
      accountEmail: 'ana@example.com',
      updatedAt: LATER,
    })
    created.replaceTokens(
      {
        accessToken: 'access-3',
        refreshToken: 'refresh-3',
        expiresAt: LATER,
        accountEmail: 'new@example.com',
      },
      LATER,
    )
    expect(created.accountEmail).toBe('new@example.com')
  })
})
