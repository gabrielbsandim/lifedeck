// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'

const container = {
  googleCalendarAuthUrl: vi.fn(),
  connectGoogleCalendar: vi.fn(),
  watchGoogleCalendar: vi.fn(),
  pullCalendarChanges: vi.fn(),
}
const getUserIdFromRequest = vi.fn()
const isFeatureEnabled = vi.fn()
const requireFeature = vi.fn()
const requireEntitlement = vi.fn()

vi.mock('@/server/container', () => ({
  getContainer: () => container,
  googleCalendarRedirectUri: () => 'https://lifedeck.test/redirect',
}))
vi.mock('@/server/session/session', () => ({
  getUserIdFromRequest: (request: Request) => getUserIdFromRequest(request),
}))
vi.mock('@/server/api/features', () => ({
  isFeatureEnabled: (feature: string) => isFeatureEnabled(feature),
}))
vi.mock('@/server/api/entitlement-guard', () => ({
  requireFeature: (feature: string) => requireFeature(feature),
  requireEntitlement: (userId: string, name: string) =>
    requireEntitlement(userId, name),
}))

const connect = await import('@/app/api/v1/calendar/google/connect/route')
const callback = await import('@/app/api/v1/calendar/google/callback/route')

const ORIGIN = 'https://lifedeck.test'
const COOKIE = 'lifedeck_calendar_oauth_state'
const refusal = () => NextResponse.json({}, { status: 403 })

function location(response: Response): string {
  return response.headers.get('location') ?? ''
}

describe('GET /calendar/google/connect', () => {
  const start = () =>
    connect.GET(new Request(`${ORIGIN}/api/v1/calendar/google/connect`))

  beforeEach(() => {
    vi.resetAllMocks()
    requireFeature.mockReturnValue(null)
    getUserIdFromRequest.mockResolvedValue('user-1')
    requireEntitlement.mockResolvedValue(null)
    container.googleCalendarAuthUrl.mockImplementation(
      (state: string) => `https://accounts.google.test/o?state=${state}`,
    )
  })

  it('sends the user to Google with a state it also keeps in a cookie', async () => {
    const response = await start()

    const state = new URL(location(response)).searchParams.get('state')
    expect(response.status).toBe(307)
    expect(state).toMatch(/^[0-9a-f-]{36}$/)
    expect(response.headers.get('set-cookie')).toContain(`=${state}`)
  })

  it('answers with the feature gate while calendar is off', async () => {
    requireFeature.mockReturnValue(refusal())

    expect((await start()).status).toBe(403)
    expect(getUserIdFromRequest).not.toHaveBeenCalled()
  })

  it('sends an anonymous visitor to sign in', async () => {
    getUserIdFromRequest.mockResolvedValue(null)

    expect(location(await start())).toBe(`${ORIGIN}/?auth=required`)
  })

  it('does not start the flow for a plan without calendar sync', async () => {
    requireEntitlement.mockResolvedValue(refusal())

    expect(location(await start())).toBe(`${ORIGIN}/calendar?calendar=error`)
    expect(container.googleCalendarAuthUrl).not.toHaveBeenCalled()
  })
})

describe('GET /calendar/google/callback', () => {
  const finish = (query = '?code=abc&state=s-1', cookie = `${COOKIE}=s-1`) =>
    callback.GET(
      new Request(`${ORIGIN}/api/v1/calendar/google/callback${query}`, {
        headers: cookie ? { cookie: `theme=dark; ${cookie}` } : {},
      }),
    )

  beforeEach(() => {
    vi.resetAllMocks()
    isFeatureEnabled.mockReturnValue(true)
    getUserIdFromRequest.mockResolvedValue('user-1')
    requireEntitlement.mockResolvedValue(null)
  })

  it('connects, opens the watch channel, pulls and clears the state', async () => {
    const response = await finish()

    expect(location(response)).toBe(`${ORIGIN}/calendar?calendar=connected`)
    expect(container.connectGoogleCalendar).toHaveBeenCalledWith(
      'user-1',
      'abc',
      'https://lifedeck.test/redirect',
    )
    expect(container.watchGoogleCalendar).toHaveBeenCalledWith(
      'user-1',
      `${ORIGIN}/api/v1/webhooks/google`,
    )
    expect(container.pullCalendarChanges).toHaveBeenCalledWith('user-1', {
      force: true,
    })
    expect(response.headers.get('set-cookie')).toContain(`${COOKIE}=;`)
  })

  it('keeps the connection when the first sync fails', async () => {
    container.watchGoogleCalendar.mockRejectedValue(new Error('quota'))

    expect(location(await finish())).toBe(
      `${ORIGIN}/calendar?calendar=connected`,
    )
  })

  it.each([
    ['no code', '?state=s-1', `${COOKIE}=s-1`],
    ['no state', '?code=abc', `${COOKIE}=s-1`],
    ['a state that is not the one in the cookie', undefined, `${COOKIE}=other`],
    ['no cookie at all', undefined, ''],
    ['a cookie header without the state', undefined, 'other=1'],
  ])('refuses %s', async (_, query, cookie) => {
    const response = await finish(query, cookie)

    expect(location(response)).toBe(`${ORIGIN}/calendar?calendar=error`)
    expect(container.connectGoogleCalendar).not.toHaveBeenCalled()
  })

  it('reads a state that was percent-encoded in the cookie', async () => {
    const response = await finish('?code=abc&state=a%3Db', `${COOKIE}=a%3Db`)

    expect(location(response)).toBe(`${ORIGIN}/calendar?calendar=connected`)
  })

  it('goes home while calendar is off', async () => {
    isFeatureEnabled.mockReturnValue(false)

    expect(location(await finish())).toBe(`${ORIGIN}/`)
  })

  it('sends an anonymous visitor to sign in', async () => {
    getUserIdFromRequest.mockResolvedValue(null)

    expect(location(await finish())).toBe(`${ORIGIN}/?auth=required`)
  })

  it('refuses a plan without calendar sync', async () => {
    requireEntitlement.mockResolvedValue(refusal())

    expect(location(await finish())).toBe(`${ORIGIN}/calendar?calendar=error`)
    expect(container.connectGoogleCalendar).not.toHaveBeenCalled()
  })

  it('reports an exchange that Google refused', async () => {
    container.connectGoogleCalendar.mockRejectedValue(new Error('bad code'))

    expect(location(await finish())).toBe(`${ORIGIN}/calendar?calendar=error`)
  })
})
