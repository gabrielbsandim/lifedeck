// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const container = { handleCalendarNotification: vi.fn() }
const isFeatureEnabled = vi.fn()
const config = {
  production: false,
  google: { calendarWebhookToken: 'channel-token' as string | undefined },
}

vi.mock('@/server/container', () => ({ getContainer: () => container }))
vi.mock('@/server/config', () => ({ appConfig: () => config }))
vi.mock('@/server/api/features', () => ({
  isFeatureEnabled: (feature: string) => isFeatureEnabled(feature),
}))
vi.mock('@/server/api/logger', () => ({ log: vi.fn() }))

const { POST } = await import('@/app/api/v1/webhooks/google/route')

function notify(headers: Record<string, string>) {
  return POST(
    new Request('https://lifedeck.test/api/v1/webhooks/google', {
      method: 'POST',
      headers,
    }),
  )
}

const CHANGE = {
  'x-goog-channel-token': 'channel-token',
  'x-goog-channel-id': 'channel-1',
  'x-goog-resource-state': 'exists',
}

describe('POST /webhooks/google', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    isFeatureEnabled.mockReturnValue(true)
    config.production = false
    config.google.calendarWebhookToken = 'channel-token'
  })

  it('syncs the channel a change notification names', async () => {
    const response = await notify(CHANGE)

    expect(response.status).toBe(200)
    expect(container.handleCalendarNotification).toHaveBeenCalledWith(
      'channel-1',
    )
  })

  it.each([
    ['the opening handshake', { ...CHANGE, 'x-goog-resource-state': 'sync' }],
    [
      'a notification without a channel',
      { 'x-goog-channel-token': 'channel-token' },
    ],
  ])('acknowledges %s without syncing', async (_, headers) => {
    const response = await notify(headers)

    expect(response.status).toBe(200)
    expect(container.handleCalendarNotification).not.toHaveBeenCalled()
  })

  it.each([
    ['another token', { ...CHANGE, 'x-goog-channel-token': 'x' }],
    [
      'no token',
      { 'x-goog-channel-id': 'channel-1', 'x-goog-resource-state': 'exists' },
    ],
  ])('refuses a notification with %s', async (_, headers) => {
    const response = await notify(headers)

    expect(response.status).toBe(401)
    expect(container.handleCalendarNotification).not.toHaveBeenCalled()
  })

  it('accepts any caller outside production when no token is set', async () => {
    config.google.calendarWebhookToken = undefined

    expect((await notify(CHANGE)).status).toBe(200)
  })

  it.each([
    ['with a token header', CHANGE],
    [
      'without one',
      { 'x-goog-channel-id': 'channel-1', 'x-goog-resource-state': 'exists' },
    ],
  ])(
    'refuses a caller %s in production when no token is set',
    async (_, headers) => {
      config.google.calendarWebhookToken = undefined
      config.production = true

      expect((await notify(headers)).status).toBe(401)
      expect(container.handleCalendarNotification).not.toHaveBeenCalled()
    },
  )

  it('is not there while calendar is off', async () => {
    isFeatureEnabled.mockReturnValue(false)

    expect((await notify(CHANGE)).status).toBe(404)
  })

  it('answers a failed sync as a server error', async () => {
    container.handleCalendarNotification.mockRejectedValue(new Error('db'))

    expect((await notify(CHANGE)).status).toBe(500)
  })
})
