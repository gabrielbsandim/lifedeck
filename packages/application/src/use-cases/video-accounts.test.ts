import { describe, expect, it } from 'vitest'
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
