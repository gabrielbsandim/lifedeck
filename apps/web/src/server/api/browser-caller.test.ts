// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'

const getUserIdFromRequest = vi.fn()
const requireEntitlement = vi.fn()

vi.mock('@/server/session/session', () => ({
  getUserIdFromRequest: (request: Request) => getUserIdFromRequest(request),
}))
vi.mock('@/server/api/entitlement-guard', () => ({
  requireEntitlement: (userId: string, entitlement: string) =>
    requireEntitlement(userId, entitlement),
}))

const { browserCaller } = await import('@/server/api/browser-caller')

const request = new Request(
  'https://lifedeck.test/api/v1/calendar/google/connect',
)
const denied = () =>
  NextResponse.redirect(new URL('/calendar?calendar=error', request.url))

describe('browserCaller', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    getUserIdFromRequest.mockResolvedValue('user-1')
    requireEntitlement.mockResolvedValue(null)
  })

  it('hands back the signed-in user whose plan includes the feature', async () => {
    expect(await browserCaller(request, 'calendarSync', denied)).toBe('user-1')
    expect(requireEntitlement).toHaveBeenCalledWith('user-1', 'calendarSync')
  })

  it('sends a browser with no session to sign in, before the plan is read', async () => {
    getUserIdFromRequest.mockResolvedValue(null)

    const answer = await browserCaller(request, 'calendarSync', denied)

    expect((answer as NextResponse).headers.get('location')).toBe(
      'https://lifedeck.test/?auth=required',
    )
    expect(requireEntitlement).not.toHaveBeenCalled()
  })

  it('answers with the page the route chose when the plan lacks the feature', async () => {
    requireEntitlement.mockResolvedValue(NextResponse.json({}, { status: 402 }))

    const answer = await browserCaller(request, 'calendarSync', denied)

    expect((answer as NextResponse).status).toBe(307)
    expect((answer as NextResponse).headers.get('location')).toBe(
      'https://lifedeck.test/calendar?calendar=error',
    )
  })
})
