// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NotFoundError } from '@lifedeck/application'
import type * as RateLimit from '@/server/api/rate-limit'
import type * as Session from '@/server/session/session'

const container = {
  setAssistantProfile: vi.fn(),
  setAvatar: vi.fn(),
  removeAvatar: vi.fn(),
  setCarryOverMode: vi.fn(),
  exportUserData: vi.fn(),
  listAccountActivity: vi.fn(),
  setReminderPreferences: vi.fn(),
  renameUser: vi.fn(),
  deleteUser: vi.fn(),
  setTimezone: vi.fn(),
  markNotificationRead: vi.fn(),
  registerPushDevice: vi.fn(),
  unregisterPushDevice: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  listNotifications: vi.fn(),
  cancelSubscription: vi.fn(),
  getSubscription: vi.fn(),
  startCheckout: vi.fn(),
  startLocalCheckout: vi.fn(),
  getUser: vi.fn(),
  getUsage: vi.fn(),
  sendDailyDigest: vi.fn(),
  startWhatsappPairing: vi.fn(),
  getWhatsappChannel: vi.fn(),
  revokeSessions: vi.fn(),
  entitlements: { for: vi.fn() },
}
const getUserIdFromRequest = vi.fn()
const isFeatureEnabled = vi.fn()
const checkCheckoutRateLimit = vi.fn()
const checkPairingRateLimit = vi.fn()

vi.mock('@/server/container', () => ({ getContainer: () => container }))
vi.mock('@/server/session/session', async importOriginal => ({
  ...(await importOriginal<typeof Session>()),
  getUserIdFromRequest: (request: Request) => getUserIdFromRequest(request),
}))
vi.mock('@/server/api/logger', () => ({ log: vi.fn() }))
vi.mock('@/server/api/features', () => ({
  isFeatureEnabled: (feature: string) => isFeatureEnabled(feature),
}))
vi.mock('@/server/api/rate-limit', async importOriginal => ({
  ...(await importOriginal<typeof RateLimit>()),
  checkCheckoutRateLimit: (id: string) => checkCheckoutRateLimit(id),
  checkPairingRateLimit: (id: string) => checkPairingRateLimit(id),
}))

const account = await import('@/app/api/v1/account/route')
const profile = await import('@/app/api/v1/account/assistant-profile/route')
const avatar = await import('@/app/api/v1/account/avatar/route')
const carryOver = await import('@/app/api/v1/account/carry-over/route')
const activity = await import('@/app/api/v1/account/activity/route')
const dataExport = await import('@/app/api/v1/account/export/route')
const reminders = await import('@/app/api/v1/account/reminders/route')
const timezone = await import('@/app/api/v1/account/timezone/route')
const notifications = await import('@/app/api/v1/notifications/route')
const notification = await import('@/app/api/v1/notifications/[id]/read/route')
const readAll = await import('@/app/api/v1/notifications/read/route')
const devices = await import('@/app/api/v1/notifications/devices/route')
const cancel = await import('@/app/api/v1/billing/cancel/route')
const subscription = await import('@/app/api/v1/billing/subscription/route')
const checkout = await import('@/app/api/v1/billing/checkout/route')
const localCheckout = await import('@/app/api/v1/billing/local-checkout/route')
const usage = await import('@/app/api/v1/usage/route')
const digest = await import('@/app/api/v1/digest/route')
const pairing = await import('@/app/api/v1/messaging/whatsapp/pairing/route')
const me = await import('@/app/api/v1/sessions/me/route')
const sessions = await import('@/app/api/v1/sessions/route')

const ORIGIN = 'https://lifedeck.test/api/v1'
const BODY = { value: 'x' }
const CHECKOUT = { plan: 'pro', interval: 'monthly', market: 'INTL' }
const PIX = {
  method: 'pix',
  plan: 'pro',
  interval: 'monthly',
  cpfCnpj: '529.982.247-25',
}
const withId = { params: Promise.resolve({ id: 'id-1' }) }
const ALLOWED = { ok: true, limit: 10, remaining: 9, reset: 0 }
const LIMITED = { ok: false, limit: 10, remaining: 0, reset: 0 }

type Handler = (request: Request, context: typeof withId) => Promise<Response>

type Case = {
  name: string
  handler: Handler
  method: string
  path: string
  body?: unknown
  calls: Exclude<keyof typeof container, 'entitlements'>
  with: unknown[]
  feature?: string
}

const cases: Case[] = [
  {
    name: 'set assistant profile',
    handler: profile.PATCH,
    method: 'PATCH',
    path: '/account/assistant-profile',
    body: BODY,
    calls: 'setAssistantProfile',
    with: ['user-1', BODY],
  },
  {
    name: 'remove avatar',
    handler: avatar.DELETE,
    method: 'DELETE',
    path: '/account/avatar',
    calls: 'removeAvatar',
    with: ['user-1'],
  },
  {
    name: 'set carry-over mode',
    handler: carryOver.PATCH,
    method: 'PATCH',
    path: '/account/carry-over',
    body: BODY,
    calls: 'setCarryOverMode',
    with: ['user-1', BODY],
  },
  {
    name: 'list account activity',
    handler: activity.GET,
    method: 'GET',
    path: '/account/activity',
    calls: 'listAccountActivity',
    with: ['user-1'],
  },
  {
    name: 'export data',
    handler: dataExport.GET,
    method: 'GET',
    path: '/account/export',
    calls: 'exportUserData',
    with: ['user-1', expect.any(Date)],
  },
  {
    name: 'set reminder preferences',
    handler: reminders.PATCH,
    method: 'PATCH',
    path: '/account/reminders',
    body: BODY,
    calls: 'setReminderPreferences',
    with: ['user-1', BODY],
  },
  {
    name: 'rename user',
    handler: account.PATCH,
    method: 'PATCH',
    path: '/account',
    body: BODY,
    calls: 'renameUser',
    with: ['user-1', BODY],
  },
  {
    name: 'delete account',
    handler: account.DELETE,
    method: 'DELETE',
    path: '/account',
    calls: 'deleteUser',
    with: ['user-1'],
  },
  {
    name: 'set timezone',
    handler: timezone.PATCH,
    method: 'PATCH',
    path: '/account/timezone',
    body: BODY,
    calls: 'setTimezone',
    with: ['user-1', BODY],
  },
  {
    name: 'list notifications',
    handler: notifications.GET,
    method: 'GET',
    path: '/notifications',
    calls: 'listNotifications',
    with: ['user-1'],
  },
  {
    name: 'mark notification read',
    handler: notification.POST,
    method: 'POST',
    path: '/notifications/id-1/read',
    calls: 'markNotificationRead',
    with: ['user-1', 'id-1'],
  },
  {
    name: 'mark all notifications read',
    handler: readAll.POST,
    method: 'POST',
    path: '/notifications/read',
    calls: 'markAllNotificationsRead',
    with: ['user-1'],
  },
  {
    name: 'register push device',
    handler: devices.POST,
    method: 'POST',
    path: '/notifications/devices',
    body: BODY,
    calls: 'registerPushDevice',
    with: ['user-1', BODY],
  },
  {
    name: 'unregister push device',
    handler: devices.DELETE,
    method: 'DELETE',
    path: '/notifications/devices',
    body: BODY,
    calls: 'unregisterPushDevice',
    with: ['user-1', BODY],
  },
  {
    name: 'cancel subscription',
    handler: cancel.POST,
    method: 'POST',
    path: '/billing/cancel',
    calls: 'cancelSubscription',
    with: ['user-1'],
    feature: 'billing',
  },
  {
    name: 'get subscription',
    handler: subscription.GET,
    method: 'GET',
    path: '/billing/subscription',
    calls: 'getSubscription',
    with: ['user-1'],
    feature: 'billing',
  },
  {
    name: 'start checkout',
    handler: checkout.POST,
    method: 'POST',
    path: '/billing/checkout',
    body: CHECKOUT,
    calls: 'startCheckout',
    with: [
      {
        userId: 'user-1',
        email: 'me@lifedeck.test',
        plan: 'pro',
        interval: 'monthly',
        successUrl: 'https://lifedeck.test/settings/billing?status=success',
        cancelUrl: 'https://lifedeck.test/settings/billing?status=cancelled',
      },
    ],
    feature: 'billing',
  },
  {
    name: 'start local checkout',
    handler: localCheckout.POST,
    method: 'POST',
    path: '/billing/local-checkout',
    body: PIX,
    calls: 'startLocalCheckout',
    with: [expect.objectContaining({ userId: 'user-1', remoteIp: '0.0.0.0' })],
    feature: 'billing',
  },
  {
    name: 'get usage',
    handler: usage.GET,
    method: 'GET',
    path: '/usage',
    calls: 'getUsage',
    with: ['user-1'],
    feature: 'v2',
  },
  {
    name: 'send digest',
    handler: digest.POST,
    method: 'POST',
    path: '/digest',
    calls: 'sendDailyDigest',
    with: ['user-1'],
  },
  {
    name: 'start whatsapp pairing',
    handler: pairing.POST,
    method: 'POST',
    path: '/messaging/whatsapp/pairing',
    body: { phone: ' +55 67 99999-0000 ' },
    calls: 'startWhatsappPairing',
    with: ['user-1', '+55 67 99999-0000'],
    feature: 'whatsapp',
  },
  {
    name: 'get whatsapp channel',
    handler: pairing.GET,
    method: 'GET',
    path: '/messaging/whatsapp/pairing',
    calls: 'getWhatsappChannel',
    with: ['user-1'],
    feature: 'whatsapp',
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

const gated = cases.filter(each => each.feature)
const withBody = cases.filter(each => each.body)

describe('account, notification and billing routes', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://lifedeck.test')
    vi.stubEnv('WHATSAPP_BOT_NUMBER', '+55 (67) 3000-0000')
    getUserIdFromRequest.mockResolvedValue('user-1')
    isFeatureEnabled.mockReturnValue(true)
    checkCheckoutRateLimit.mockResolvedValue(ALLOWED)
    checkPairingRateLimit.mockResolvedValue(ALLOWED)
    container.getUser.mockResolvedValue({
      id: 'user-1',
      email: 'me@lifedeck.test',
    })
    container.startCheckout.mockResolvedValue({ url: 'https://pay.test/c' })
    container.startWhatsappPairing.mockResolvedValue({ status: 'paired' })
    container.getWhatsappChannel.mockResolvedValue({ status: 'none' })
  })

  it.each(cases)('$name runs for the signed-in user', async each => {
    const response = await each.handler(send(each), withId)

    expect(response.status).toBe(200)
    expect(container[each.calls]).toHaveBeenCalledWith(...each.with)
  })

  it.each(cases)('$name answers 401 to an anonymous caller', async each => {
    getUserIdFromRequest.mockResolvedValue(null)

    const response = await each.handler(send(each), withId)

    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'UNAUTHORIZED' },
    })
    expect(container[each.calls]).not.toHaveBeenCalled()
  })

  it.each(cases)('$name maps a use case failure', async each => {
    container[each.calls].mockRejectedValue(new NotFoundError('Missing.'))

    const response = await each.handler(send(each), withId)

    expect(response.status).toBe(404)
  })

  it.each(gated)('$name is hidden while $feature is off', async each => {
    isFeatureEnabled.mockReturnValue(false)

    const response = await each.handler(send(each), withId)

    expect(response.status).toBe(404)
    expect(isFeatureEnabled).toHaveBeenCalledWith(each.feature)
    expect(getUserIdFromRequest).not.toHaveBeenCalled()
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

  describe('avatar upload', () => {
    const upload = (bytes: number) =>
      new Request(`${ORIGIN}/account/avatar`, {
        method: 'POST',
        headers: { 'content-type': 'image/png' },
        body: new Uint8Array(bytes),
      })

    it('stores the bytes with their content type', async () => {
      const response = await avatar.POST(upload(16))

      expect(response.status).toBe(200)
      expect(container.setAvatar).toHaveBeenCalledWith('user-1', {
        data: expect.any(Uint8Array),
        contentType: 'image/png',
      })
    })

    it('refuses an image over 512 KB', async () => {
      const response = await avatar.POST(upload(512 * 1024 + 1))

      expect(response.status).toBe(422)
      expect(container.setAvatar).not.toHaveBeenCalled()
    })

    it('answers 401 to an anonymous caller', async () => {
      getUserIdFromRequest.mockResolvedValue(null)

      const response = await avatar.POST(upload(16))

      expect(response.status).toBe(401)
    })
  })

  it('serves the export as a downloadable JSON file', async () => {
    container.exportUserData.mockResolvedValue({ lists: [] })

    const response = await dataExport.GET(
      send({ method: 'GET', path: '/account/export' }),
    )

    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="lifedeck-export.json"',
    )
    await expect(response.json()).resolves.toEqual({ data: { lists: [] } })
  })

  it('clears the session cookie when the account is deleted', async () => {
    const response = await account.DELETE(
      send({ method: 'DELETE', path: '/account' }),
    )

    expect(response.headers.get('set-cookie')).toMatch(/Max-Age=0/)
  })

  it('returns the checkout url', async () => {
    const response = await checkout.POST(
      send({ method: 'POST', path: '/billing/checkout', body: CHECKOUT }),
    )

    await expect(response.json()).resolves.toEqual({
      data: { url: 'https://pay.test/c' },
    })
  })

  it('refuses a checkout body outside the schema', async () => {
    const response = await checkout.POST(
      send({ method: 'POST', path: '/billing/checkout', body: { plan: 'x' } }),
    )

    expect(response.status).toBe(422)
    expect(container.startCheckout).not.toHaveBeenCalled()
  })

  it('refuses a Brazilian checkout and names the route that takes it', async () => {
    const response = await checkout.POST(
      send({
        method: 'POST',
        path: '/billing/checkout',
        body: { ...CHECKOUT, market: 'BR' },
      }),
    )

    expect(response.status).toBe(422)
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        details: {
          issues: [
            {
              path: ['market'],
              message: expect.stringContaining('/billing/local-checkout'),
            },
          ],
        },
      },
    })
    expect(container.startCheckout).not.toHaveBeenCalled()
  })

  it('throttles local checkout per user and reads the forwarded ip', async () => {
    await localCheckout.POST(
      send(
        { method: 'POST', path: '/billing/local-checkout', body: PIX },
        { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' },
      ),
    )

    expect(checkCheckoutRateLimit).toHaveBeenCalledWith('checkout:user-1')
    expect(container.startLocalCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ remoteIp: '203.0.113.9' }),
    )
  })

  it('answers 429 to a throttled local checkout', async () => {
    checkCheckoutRateLimit.mockResolvedValue(LIMITED)

    const response = await localCheckout.POST(
      send({ method: 'POST', path: '/billing/local-checkout', body: PIX }),
    )

    expect(response.status).toBe(429)
    expect(container.startLocalCheckout).not.toHaveBeenCalled()
  })

  it('adds the deep link and bot number to a pending pairing', async () => {
    container.startWhatsappPairing.mockResolvedValue({
      status: 'pending',
      code: '123456',
    })

    const response = await pairing.POST(
      send({ method: 'POST', path: '/messaging/whatsapp/pairing', body: {} }),
    )

    expect(checkPairingRateLimit).toHaveBeenCalledWith('pairing:user-1')
    await expect(response.json()).resolves.toEqual({
      data: {
        status: 'pending',
        code: '123456',
        deepLink: expect.stringContaining('123456'),
        waNumber: '556730000000',
      },
    })
  })

  it('answers 429 to a throttled pairing', async () => {
    checkPairingRateLimit.mockResolvedValue(LIMITED)

    const response = await pairing.POST(
      send({ method: 'POST', path: '/messaging/whatsapp/pairing', body: {} }),
    )

    expect(response.status).toBe(429)
    expect(container.startWhatsappPairing).not.toHaveBeenCalled()
  })

  it('reports the channel with the bot number', async () => {
    const response = await pairing.GET(
      send({ method: 'GET', path: '/messaging/whatsapp/pairing' }),
    )

    await expect(response.json()).resolves.toEqual({
      data: { status: 'none', waNumber: '556730000000' },
    })
  })

  describe('current session', () => {
    const request = () =>
      send(
        { method: 'GET', path: '/sessions/me' },
        { 'x-vercel-ip-country': 'BR' },
      )

    it('returns the user with plan, entitlements, features and country', async () => {
      container.entitlements.for.mockResolvedValue({
        plan: 'pro',
        entitlements: ['calendarSync'],
      })
      isFeatureEnabled.mockImplementation(feature => feature !== 'booking')

      const response = await me.GET(request())

      await expect(response.json()).resolves.toEqual({
        data: {
          id: 'user-1',
          email: 'me@lifedeck.test',
          plan: 'pro',
          entitlements: ['calendarSync'],
          features: {
            calendar: true,
            whatsapp: true,
            billing: true,
            booking: false,
          },
          country: 'BR',
        },
      })
    })

    it('answers 401 without a session', async () => {
      getUserIdFromRequest.mockResolvedValue(null)

      const response = await me.GET(request())

      expect(response.status).toBe(401)
      expect(container.getUser).not.toHaveBeenCalled()
    })

    it('maps a missing user', async () => {
      container.getUser.mockRejectedValue(new NotFoundError('Missing.'))

      const response = await me.GET(request())

      expect(response.status).toBe(404)
    })
  })

  describe('sign out', () => {
    const request = (query = '') =>
      send({ method: 'DELETE', path: `/sessions${query}` })

    it('clears the cookie of this device without asking who it is', async () => {
      const response = await sessions.DELETE(request())

      expect(response.status).toBe(200)
      expect(response.headers.get('set-cookie')).toMatch(/Max-Age=0/)
      expect(getUserIdFromRequest).not.toHaveBeenCalled()
      expect(container.revokeSessions).not.toHaveBeenCalled()
    })

    it('revokes every session on scope=all', async () => {
      const response = await sessions.DELETE(request('?scope=all'))

      expect(response.status).toBe(200)
      expect(response.headers.get('set-cookie')).toMatch(/Max-Age=0/)
      expect(container.revokeSessions).toHaveBeenCalledWith('user-1')
    })

    it('answers 401 to scope=all without a session', async () => {
      getUserIdFromRequest.mockResolvedValue(null)

      const response = await sessions.DELETE(request('?scope=all'))

      expect(response.status).toBe(401)
      expect(container.revokeSessions).not.toHaveBeenCalled()
    })

    it('maps a failing revocation', async () => {
      container.revokeSessions.mockRejectedValue(new Error('db down'))

      const response = await sessions.DELETE(request('?scope=all'))

      expect(response.status).toBe(500)
    })
  })
})
