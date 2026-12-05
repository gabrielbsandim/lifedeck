// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'
import { NotFoundError } from '@lifedeck/application'

const container = {
  authenticateApiKey: vi.fn(),
  connectCalendarWithCredentials: vi.fn(),
  pullCalendarChanges: vi.fn(),
  setDefaultCalendar: vi.fn(),
  disconnectCalendar: vi.fn(),
  listCalendarConnections: vi.fn(),
  updateCalendarOccurrence: vi.fn(),
  deleteCalendarOccurrence: vi.fn(),
  getCalendarEvent: vi.fn(),
  updateCalendarEvent: vi.fn(),
  deleteCalendarEvent: vi.fn(),
  listCalendarEvents: vi.fn(),
  createCalendarEvent: vi.fn(),
  findFreeSlots: vi.fn(),
}
const getUserIdFromRequest = vi.fn()
const requireFeature = vi.fn()
const requireEntitlement = vi.fn()
const requirePremium = vi.fn()

vi.mock('@/server/container', () => ({ getContainer: () => container }))
vi.mock('@/server/session/session', () => ({
  getUserIdFromRequest: (request: Request) => getUserIdFromRequest(request),
}))
vi.mock('@/server/api/logger', () => ({ log: vi.fn() }))
vi.mock('@/server/api/entitlement-guard', () => ({
  requireFeature: (feature: string) => requireFeature(feature),
  requireEntitlement: (userId: string, entitlement: string) =>
    requireEntitlement(userId, entitlement),
  requirePremium: (userId: string) => requirePremium(userId),
}))

const apple = await import('@/app/api/v1/calendar/apple/connect/route')
const calcom = await import('@/app/api/v1/calendar/calcom/connect/route')
const connections = await import('@/app/api/v1/calendar/connections/route')
const connection = await import('@/app/api/v1/calendar/connections/[id]/route')
const defaultCalendar = await import(
  '@/app/api/v1/calendar/connections/[id]/default/route'
)
const events = await import('@/app/api/v1/calendar/events/route')
const event = await import('@/app/api/v1/calendar/events/[id]/route')
const occurrences = await import(
  '@/app/api/v1/calendar/events/[id]/occurrences/route'
)
const findTime = await import('@/app/api/v1/calendar/find-time/route')

const ORIGIN = 'https://lifedeck.test/api/v1/calendar'
const BODY = { title: 'x' }
const withId = { params: Promise.resolve({ id: 'id-1' }) }
const denied = (status: number) =>
  NextResponse.json({ error: { code: 'DENIED' } }, { status })

type Handler = (request: Request, context: typeof withId) => Promise<Response>

type Case = {
  name: string
  handler: Handler
  method: string
  path: string
  body?: unknown
  calls: keyof typeof container
  with: unknown[]
  status: number
  scope: string
  entitlement: string
}

const cases: Case[] = [
  {
    name: 'connect apple',
    handler: apple.POST,
    method: 'POST',
    path: '/apple/connect',
    body: { email: ' me@icloud.test ', appPassword: ' abcd ' },
    calls: 'connectCalendarWithCredentials',
    with: [
      'user-1',
      { provider: 'apple', accountEmail: 'me@icloud.test', secret: 'abcd' },
    ],
    status: 201,
    scope: 'calendar:write',
    entitlement: 'calendarSync',
  },
  {
    name: 'connect cal.com',
    handler: calcom.POST,
    method: 'POST',
    path: '/calcom/connect',
    body: { email: ' me@cal.test ', apiKey: ' key ' },
    calls: 'connectCalendarWithCredentials',
    with: [
      'user-1',
      { provider: 'calcom', accountEmail: 'me@cal.test', secret: 'key' },
    ],
    status: 201,
    scope: 'calendar:write',
    entitlement: 'calendarSync',
  },
  {
    name: 'set default calendar',
    handler: defaultCalendar.POST,
    method: 'POST',
    path: '/connections/id-1/default',
    calls: 'setDefaultCalendar',
    with: ['user-1', 'id-1'],
    status: 200,
    scope: 'calendar:write',
    entitlement: 'calendarSync',
  },
  {
    name: 'disconnect calendar',
    handler: connection.DELETE,
    method: 'DELETE',
    path: '/connections/id-1',
    calls: 'disconnectCalendar',
    with: ['user-1', 'id-1'],
    status: 200,
    scope: 'calendar:write',
    entitlement: 'calendarSync',
  },
  {
    name: 'list connections',
    handler: connections.GET,
    method: 'GET',
    path: '/connections',
    calls: 'listCalendarConnections',
    with: ['user-1'],
    status: 200,
    scope: 'calendar:read',
    entitlement: 'calendarSync',
  },
  {
    name: 'update occurrence',
    handler: occurrences.POST,
    method: 'POST',
    path: '/events/id-1/occurrences',
    body: BODY,
    calls: 'updateCalendarOccurrence',
    with: ['user-1', 'id-1', BODY],
    status: 200,
    scope: 'calendar:write',
    entitlement: 'calendarSync',
  },
  {
    name: 'delete occurrence',
    handler: occurrences.DELETE,
    method: 'DELETE',
    path: '/events/id-1/occurrences?occurrenceStart=2026-12-05T10:00:00Z',
    calls: 'deleteCalendarOccurrence',
    with: ['user-1', 'id-1', '2026-12-05T10:00:00Z'],
    status: 200,
    scope: 'calendar:write',
    entitlement: 'calendarSync',
  },
  {
    name: 'get event',
    handler: event.GET,
    method: 'GET',
    path: '/events/id-1',
    calls: 'getCalendarEvent',
    with: ['user-1', 'id-1'],
    status: 200,
    scope: 'calendar:read',
    entitlement: 'calendarSync',
  },
  {
    name: 'update event',
    handler: event.PATCH,
    method: 'PATCH',
    path: '/events/id-1',
    body: BODY,
    calls: 'updateCalendarEvent',
    with: ['user-1', 'id-1', BODY],
    status: 200,
    scope: 'calendar:write',
    entitlement: 'calendarSync',
  },
  {
    name: 'delete event',
    handler: event.DELETE,
    method: 'DELETE',
    path: '/events/id-1',
    calls: 'deleteCalendarEvent',
    with: ['user-1', 'id-1'],
    status: 200,
    scope: 'calendar:write',
    entitlement: 'calendarSync',
  },
  {
    name: 'list events',
    handler: events.GET,
    method: 'GET',
    path: '/events?from=2026-12-01&to=2026-12-31',
    calls: 'listCalendarEvents',
    with: ['user-1', { from: '2026-12-01', to: '2026-12-31' }],
    status: 200,
    scope: 'calendar:read',
    entitlement: 'calendarSync',
  },
  {
    name: 'create event',
    handler: events.POST,
    method: 'POST',
    path: '/events',
    body: BODY,
    calls: 'createCalendarEvent',
    with: ['user-1', BODY],
    status: 201,
    scope: 'calendar:write',
    entitlement: 'calendarSync',
  },
  {
    name: 'find time',
    handler: findTime.POST,
    method: 'POST',
    path: '/find-time',
    body: BODY,
    calls: 'findFreeSlots',
    with: ['user-1', BODY],
    status: 200,
    scope: 'calendar:read',
    entitlement: 'smartScheduling',
  },
]

function send(
  { method, path, body }: Pick<Case, 'method' | 'path' | 'body'>,
  headers: Record<string, string> = {},
): Request {
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const KEY = { authorization: 'Bearer tk_live_abc' }
const withBody = cases.filter(each => each.body)
const connects = cases.filter(each => each.name.startsWith('connect'))

describe('calendar routes', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    getUserIdFromRequest.mockResolvedValue('user-1')
    requireFeature.mockReturnValue(null)
    requireEntitlement.mockResolvedValue(null)
    requirePremium.mockResolvedValue(null)
    container.pullCalendarChanges.mockResolvedValue({ failed: 0 })
  })

  it.each(cases)('$name runs for an entitled user', async each => {
    const response = await each.handler(send(each), withId)

    expect(response.status).toBe(each.status)
    expect(container[each.calls]).toHaveBeenCalledWith(...each.with)
    expect(requireFeature).toHaveBeenCalledWith('calendar')
    expect(requireEntitlement).toHaveBeenCalledWith('user-1', each.entitlement)
  })

  it.each(cases)('$name is hidden while the feature is off', async each => {
    requireFeature.mockReturnValue(denied(404))

    const response = await each.handler(send(each), withId)

    expect(response.status).toBe(404)
    expect(getUserIdFromRequest).not.toHaveBeenCalled()
    expect(container[each.calls]).not.toHaveBeenCalled()
  })

  it.each(cases)('$name answers 401 to an anonymous caller', async each => {
    getUserIdFromRequest.mockResolvedValue(null)

    const response = await each.handler(send(each), withId)

    expect(response.status).toBe(401)
    expect(requireEntitlement).not.toHaveBeenCalled()
    expect(container[each.calls]).not.toHaveBeenCalled()
  })

  it.each(cases)('$name accepts a key holding $scope', async each => {
    container.authenticateApiKey.mockResolvedValue({
      keyId: 'key-1',
      userId: 'user-2',
      scopes: [each.scope],
    })

    const response = await each.handler(send(each, KEY), withId)

    expect(response.status).toBe(each.status)
    expect(requireEntitlement).toHaveBeenCalledWith('user-2', each.entitlement)
  })

  it.each(cases)('$name answers 403 to a key without $scope', async each => {
    container.authenticateApiKey.mockResolvedValue({
      keyId: 'key-1',
      userId: 'user-2',
      scopes: [],
    })

    const response = await each.handler(send(each, KEY), withId)

    expect(response.status).toBe(403)
    expect(requireEntitlement).not.toHaveBeenCalled()
    expect(container[each.calls]).not.toHaveBeenCalled()
  })

  it.each(cases)('$name refuses a plan without $entitlement', async each => {
    requireEntitlement.mockResolvedValue(denied(402))

    const response = await each.handler(send(each), withId)

    expect(response.status).toBe(402)
    expect(container[each.calls]).not.toHaveBeenCalled()
  })

  it.each(cases)('$name maps a use case failure', async each => {
    container[each.calls].mockRejectedValue(new NotFoundError('Missing.'))

    const response = await each.handler(send(each), withId)

    expect(response.status).toBe(404)
  })

  it.each(withBody)(
    '$name answers 400 to a body that is not JSON',
    async each => {
      const response = await each.handler(
        new Request(`${ORIGIN}${each.path}`, {
          method: each.method,
          body: '{not json',
        }),
        withId,
      )

      expect(response.status).toBe(400)
      expect(container[each.calls]).not.toHaveBeenCalled()
    },
  )

  it.each(connects)('$name is refused below premium', async each => {
    requirePremium.mockResolvedValue(denied(402))

    const response = await each.handler(send(each), withId)

    expect(response.status).toBe(402)
    expect(requirePremium).toHaveBeenCalledWith('user-1')
    expect(container.connectCalendarWithCredentials).not.toHaveBeenCalled()
  })

  it.each(connects)(
    '$name seeds the calendar with a forced pull',
    async each => {
      await each.handler(send(each), withId)

      expect(container.pullCalendarChanges).toHaveBeenCalledWith('user-1', {
        force: true,
      })
    },
  )

  it.each(connects)('$name survives a failing first pull', async each => {
    container.pullCalendarChanges.mockRejectedValue(new Error('google down'))

    const response = await each.handler(send(each), withId)

    expect(response.status).toBe(201)
  })

  it.each(connects)(
    '$name sends empty credentials on to validation',
    async each => {
      await each.handler(send({ ...each, body: {} }), withId)

      expect(container.connectCalendarWithCredentials).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ accountEmail: '', secret: '' }),
      )
    },
  )

  it('deletes an occurrence with an empty start when none is given', async () => {
    await occurrences.DELETE(
      send({ method: 'DELETE', path: '/events/id-1/occurrences' }),
      withId,
    )

    expect(container.deleteCalendarOccurrence).toHaveBeenCalledWith(
      'user-1',
      'id-1',
      '',
    )
  })

  it('lists events with an empty window when none is given', async () => {
    await events.GET(send({ method: 'GET', path: '/events' }))

    expect(container.listCalendarEvents).toHaveBeenCalledWith('user-1', {
      from: '',
      to: '',
    })
  })
})
