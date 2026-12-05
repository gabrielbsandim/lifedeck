import { describe, expect, it, vi } from 'vitest'
import { asEntityId } from '@lifedeck/domain'
import { NotFoundError } from '@/errors/use-case-error'
import {
  FakeVideoMeetingProvider,
  fakeVideoRegistry,
} from '@/testing/fake-video-meeting-provider'
import { FixedClock, SequentialIdGenerator } from '@/testing/fakes'
import { InMemoryVideoConnectionRepository } from '@/testing/in-memory-video-connection-repository'
import { makeVideoAccounts } from '@/use-cases/video-accounts'

const NOW = new Date('2026-11-29T12:00:00.000Z')
const OWNER = '11111111-0000-4000-8000-0000000000a1'

const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn() }

function setup() {
  const zoom = new FakeVideoMeetingProvider('zoom')
  const videoConnections = new InMemoryVideoConnectionRepository()
  const accounts = makeVideoAccounts({
    videoConnections,
    videoProviders: fakeVideoRegistry(zoom),
    ids: new SequentialIdGenerator([
      asEntityId('11111111-0000-4000-8000-000000000001'),
      asEntityId('11111111-0000-4000-8000-000000000002'),
    ]),
    clock: new FixedClock(NOW),
    logger,
  })
  return { zoom, videoConnections, accounts }
}

describe('video accounts', () => {
  it('builds the consent link of a configured provider only', () => {
    const { accounts } = setup()
    expect(accounts.authUrl('zoom', 's1')).toBe(
      'https://zoom.test/authorize?state=s1',
    )
    expect(() => accounts.authUrl('teams', 's1')).toThrow(NotFoundError)
  })

  it('opens a provider to the owners the registry allows', async () => {
    const meet = new FakeVideoMeetingProvider('meet')
    const accounts = makeVideoAccounts({
      videoConnections: new InMemoryVideoConnectionRepository(),
      videoProviders: {
        get: (name, ownerId) =>
          name === 'meet' && ownerId === OWNER ? meet : null,
      },
      ids: new SequentialIdGenerator([
        asEntityId('11111111-0000-4000-8000-000000000001'),
      ]),
      clock: new FixedClock(NOW),
      logger,
    })
    const other = '11111111-0000-4000-8000-0000000000a2'
    expect(accounts.authUrl('meet', 's1', OWNER)).toBe(
      'https://meet.test/authorize?state=s1',
    )
    expect(() => accounts.authUrl('meet', 's1', other)).toThrow(NotFoundError)
    expect((await accounts.list(other)).at(-1)).toEqual({
      provider: 'meet',
      available: false,
      connection: null,
    })
    expect((await accounts.list(OWNER)).at(-1)?.available).toBe(true)
  })

  it('connects, refreshes the same account and replaces another one', async () => {
    const { zoom, videoConnections, accounts } = setup()
    await accounts.connect(OWNER, 'zoom', 'c1')
    await accounts.connect(OWNER, 'zoom', 'c2')
    let saved = await videoConnections.listByOwner(asEntityId(OWNER))
    expect(saved).toHaveLength(1)
    expect(saved[0]?.accessToken).toBe('access-c2')

    zoom.account = { ...zoom.account, externalAccountId: 'account-2' }
    await accounts.connect(OWNER, 'zoom', 'c3')
    saved = await videoConnections.listByOwner(asEntityId(OWNER))
    expect(saved.map(item => item.externalAccountId)).toEqual(['account-2'])
  })

  it('lists every provider with its availability and account', async () => {
    const { accounts } = setup()
    expect(await accounts.list(OWNER)).toEqual([
      { provider: 'zoom', available: true, connection: null },
      { provider: 'teams', available: false, connection: null },
      { provider: 'meet', available: false, connection: null },
    ])
    await accounts.connect(OWNER, 'zoom', 'c1')
    const [zoom] = await accounts.list(OWNER)
    expect(zoom?.connection).toEqual({
      id: '11111111-0000-4000-8000-000000000001',
      accountEmail: 'host@example.com',
      connectedAt: NOW.toISOString(),
    })
  })

  it('revokes the grant at the provider on disconnect', async () => {
    const { accounts, zoom } = setup()
    const revokeGrant = vi.fn(async (_token: string) => {})
    Object.assign(zoom, { revokeGrant })
    await accounts.connect(OWNER, 'zoom', 'c1')

    await accounts.disconnect(OWNER, 'zoom')

    expect(revokeGrant.mock.calls).toEqual([['refresh-1']])
  })

  it('does not fail the disconnect when the provider refuses', async () => {
    const { accounts, zoom } = setup()
    Object.assign(zoom, {
      revokeGrant: vi.fn().mockRejectedValue(new Error('provider down')),
    })
    await accounts.connect(OWNER, 'zoom', 'c1')

    await expect(accounts.disconnect(OWNER, 'zoom')).resolves.toBeUndefined()

    expect(logger.warn).toHaveBeenCalledWith('provider grant not revoked', {
      provider: 'zoom',
      error: 'Error: provider down',
    })
  })

  it('disconnects, and revokes by the provider account id', async () => {
    const { accounts } = setup()
    await expect(accounts.disconnect(OWNER, 'zoom')).rejects.toThrow(
      NotFoundError,
    )
    await accounts.connect(OWNER, 'zoom', 'c1')
    await accounts.disconnect(OWNER, 'zoom')
    expect((await accounts.list(OWNER))[0]?.connection).toBeNull()

    await accounts.connect(OWNER, 'zoom', 'c2')
    expect(await accounts.revoke('zoom', 'account-1')).toBe(true)
    expect(await accounts.revoke('zoom', 'account-1')).toBe(false)
  })
})
