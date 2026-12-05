import { FakeUnitOfWork } from '@/testing/fakes'
import { describe, expect, it, vi } from 'vitest'
import { CalendarConnection, CalendarEvent, asEntityId } from '@lifedeck/domain'
import { NotFoundError } from '@/errors/use-case-error'
import type { CalendarProvider } from '@/ports/calendar-provider'
import { InMemoryCalendarConnectionRepository } from '@/testing/in-memory-calendar-connection-repository'
import { InMemoryCalendarEventRepository } from '@/testing/in-memory-calendar-event-repository'
import { makeDisconnectCalendar } from '@/use-cases/disconnect-calendar'

const NOW = new Date('2026-06-24T10:00:00.000Z')
const LATER = new Date('2026-06-24T12:00:00.000Z')
const OWNER_ID = 'bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb'
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const B = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'

function connection(id: string, isDefault: boolean) {
  return CalendarConnection.create({
    id: asEntityId(id),
    ownerId: asEntityId(OWNER_ID),
    provider: 'google',
    accountEmail: `${id}@example.com`,
    isDefault,
    accessToken: 'a',
    refreshToken: 'r',
    tokenExpiresAt: NOW,
    now: NOW,
  })
}

const revokeGrant = vi.fn(async (_token: string) => {})
const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn() }
const calendarProviders = {
  get: () => ({ revokeGrant }) as unknown as CalendarProvider,
}

function event(id: string, connectionId: string) {
  return CalendarEvent.create({
    id: asEntityId(id),
    ownerId: asEntityId(OWNER_ID),
    title: 'From Google',
    startsAt: new Date('2026-06-25T09:00:00.000Z'),
    endsAt: new Date('2026-06-25T10:00:00.000Z'),
    source: 'google',
    connectionId: asEntityId(connectionId),
    externalId: `ext-${id}`,
    now: NOW,
  })
}

describe('disconnectCalendar', () => {
  it('removes the connection and only its events', async () => {
    const connections = new InMemoryCalendarConnectionRepository()
    await connections.save(connection(A, false))
    await connections.save(connection(B, false))
    const events = new InMemoryCalendarEventRepository()
    await events.save(event('11111111-1111-4111-8111-111111111111', A))
    await events.save(event('22222222-2222-4222-8222-222222222222', B))
    const disconnect = makeDisconnectCalendar({
      unitOfWork: new FakeUnitOfWork(),
      calendarConnections: connections,
      calendarEvents: events,
      clock: { now: () => LATER },
      calendarProviders,
      logger,
    })

    await disconnect(OWNER_ID, A)

    expect(await connections.findById(asEntityId(A))).toBeNull()
    const remaining = await events.listByOwner(asEntityId(OWNER_ID))
    expect(remaining.map(e => e.id)).toEqual([
      '22222222-2222-4222-8222-222222222222',
    ])
  })

  it('promotes another connection to default when the default is removed', async () => {
    const connections = new InMemoryCalendarConnectionRepository()
    await connections.save(connection(A, true))
    await connections.save(connection(B, false))
    const disconnect = makeDisconnectCalendar({
      unitOfWork: new FakeUnitOfWork(),
      calendarConnections: connections,
      calendarEvents: new InMemoryCalendarEventRepository(),
      clock: { now: () => LATER },
      calendarProviders,
      logger,
    })

    await disconnect(OWNER_ID, A)

    const remaining = await connections.listByOwner(asEntityId(OWNER_ID))
    expect(remaining).toHaveLength(1)
    expect(remaining[0]?.isDefault).toBe(true)
  })

  it('leaves no default to promote when the last calendar is removed', async () => {
    const connections = new InMemoryCalendarConnectionRepository()
    await connections.save(connection(A, true))
    const disconnect = makeDisconnectCalendar({
      unitOfWork: new FakeUnitOfWork(),
      calendarConnections: connections,
      calendarEvents: new InMemoryCalendarEventRepository(),
      clock: { now: () => LATER },
      calendarProviders,
      logger,
    })

    await disconnect(OWNER_ID, A)

    expect(await connections.listByOwner(asEntityId(OWNER_ID))).toEqual([])
  })

  describe('the grant at the provider', () => {
    async function setup(saved: CalendarConnection[]) {
      const connections = new InMemoryCalendarConnectionRepository()
      for (const each of saved) {
        await connections.save(each)
      }
      revokeGrant.mockReset()
      logger.warn.mockReset()
      return makeDisconnectCalendar({
        unitOfWork: new FakeUnitOfWork(),
        calendarConnections: connections,
        calendarEvents: new InMemoryCalendarEventRepository(),
        clock: { now: () => LATER },
        calendarProviders,
        logger,
      })
    }

    it('is revoked with the refresh token once the account is gone', async () => {
      const disconnect = await setup([connection(A, true)])

      await disconnect(OWNER_ID, A)

      expect(revokeGrant.mock.calls).toEqual([['r']])
    })

    it('stays while another connection is on the same account', async () => {
      const other = CalendarConnection.create({
        id: asEntityId(B),
        ownerId: asEntityId('cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
        provider: 'google',
        accountEmail: `${A}@example.com`,
        accessToken: 'a2',
        refreshToken: 'r2',
        tokenExpiresAt: NOW,
        now: NOW,
      })
      const disconnect = await setup([connection(A, true), other])

      await disconnect(OWNER_ID, A)

      expect(revokeGrant).not.toHaveBeenCalled()
    })

    it('stays when the account of the connection is not known', async () => {
      const unnamed = CalendarConnection.create({
        id: asEntityId(A),
        ownerId: asEntityId(OWNER_ID),
        provider: 'google',
        accessToken: 'a',
        refreshToken: 'r',
        tokenExpiresAt: NOW,
        now: NOW,
      })
      const disconnect = await setup([unnamed])

      await disconnect(OWNER_ID, A)

      expect(revokeGrant).not.toHaveBeenCalled()
    })

    it('does not fail the disconnect when the provider refuses', async () => {
      const disconnect = await setup([connection(A, true)])
      revokeGrant.mockRejectedValue(new Error('provider down'))

      await expect(disconnect(OWNER_ID, A)).resolves.toBeUndefined()

      expect(logger.warn).toHaveBeenCalledWith('provider grant not revoked', {
        provider: 'google',
        error: 'Error: provider down',
      })
    })
  })

  it('throws for a missing connection', async () => {
    const disconnect = makeDisconnectCalendar({
      unitOfWork: new FakeUnitOfWork(),
      calendarConnections: new InMemoryCalendarConnectionRepository(),
      calendarEvents: new InMemoryCalendarEventRepository(),
      clock: { now: () => LATER },
      calendarProviders,
      logger,
    })
    await expect(disconnect(OWNER_ID, A)).rejects.toBeInstanceOf(NotFoundError)
  })
})
