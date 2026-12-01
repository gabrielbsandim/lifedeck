// @vitest-environment node
import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UnsupportedVideoAccountError } from '@lifedeck/application'

const video = {
  list: vi.fn(),
  disconnect: vi.fn(),
  authUrl: vi.fn(),
  connect: vi.fn(),
  revoke: vi.fn(),
}
const entitlementsFor = vi.fn()
const getUserIdFromRequest = vi.fn()

vi.mock('@/server/container', () => ({
  getContainer: () => ({
    booking: { video },
    entitlements: { for: entitlementsFor },
  }),
}))

vi.mock('@/server/session/session', () => ({
  getUserIdFromRequest: (request: Request) => getUserIdFromRequest(request),
}))

vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }))

const list = await import('@/app/api/v1/booking/video/route')
const one = await import('@/app/api/v1/booking/video/[provider]/route')
const connect = await import(
  '@/app/api/v1/booking/video/[provider]/connect/route'
)
const callback = await import(
  '@/app/api/v1/booking/video/[provider]/callback/route'
)
const zoomHook = await import('@/app/api/v1/booking/video-webhooks/zoom/route')

const BASE = 'https://app.test/api/v1/booking/video'
const params = (provider: string) => ({
  params: Promise.resolve({ provider }),
})

function request(path: string, init: RequestInit = {}): Request {
  return new Request(`${BASE}${path}`, init)
}

function withState(path: string, cookie: string): Request {
  return request(path, { headers: { cookie } })
}

beforeEach(() => {
  vi.stubEnv('FEATURES_V2', 'true')
  vi.stubEnv('FEATURE_BOOKING', 'true')
  getUserIdFromRequest.mockResolvedValue('user-1')
  entitlementsFor.mockResolvedValue({ plan: 'pro', entitlements: ['booking'] })
  video.list.mockResolvedValue([])
  video.authUrl.mockReturnValue('https://zoom.us/oauth/authorize?x=1')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe('video connection routes', () => {
  it('lists and disconnects through the host gate', async () => {
    expect((await list.GET(request(''))).status).toBe(200)
    expect(video.list).toHaveBeenCalledWith('user-1')
    const gone = await one.DELETE(
      request('/zoom', { method: 'DELETE' }),
      params('zoom'),
    )
    expect(gone.status).toBe(200)
    expect(video.disconnect).toHaveBeenCalledWith('user-1', 'zoom')
    const unknown = await one.DELETE(
      request('/webex', { method: 'DELETE' }),
      params('webex'),
    )
    expect(unknown.status).toBe(404)
  })
})

describe('video consent start', () => {
  it('redirects to the provider with a state cookie bound to it', async () => {
    const response = await connect.GET(request('/zoom/connect'), params('zoom'))
    expect(response.headers.get('location')).toBe(
      'https://zoom.us/oauth/authorize?x=1',
    )
    const [, state] = video.authUrl.mock.calls[0] as [string, string]
    expect(response.headers.get('set-cookie')).toContain(
      `lifedeck_video_oauth_state=zoom%3A${state}`,
    )
  })

  it('sends a stranger home and an unentitled or unconfigured host back', async () => {
    const off = await connect.GET(request('/x/connect'), params('webex'))
    expect(off.headers.get('location')).toBe('https://app.test/')
    getUserIdFromRequest.mockResolvedValueOnce(null)
    const anonymous = await connect.GET(
      request('/zoom/connect'),
      params('zoom'),
    )
    expect(anonymous.headers.get('location')).toContain('auth=required')
    entitlementsFor.mockResolvedValueOnce({ plan: 'free', entitlements: [] })
    const free = await connect.GET(request('/zoom/connect'), params('zoom'))
    expect(free.headers.get('location')).toContain('/booking?video=error')
    video.authUrl.mockImplementationOnce(() => {
      throw new Error('not configured')
    })
    const missing = await connect.GET(request('/zoom/connect'), params('zoom'))
    expect(missing.headers.get('location')).toContain('/booking?video=error')
  })
})

describe('video consent callback', () => {
  const cookie = 'lifedeck_video_oauth_state=teams%3As1'

  it('connects when the state matches the provider', async () => {
    const response = await callback.GET(
      withState('/teams/callback?code=c1&state=s1', cookie),
      params('teams'),
    )
    expect(video.connect).toHaveBeenCalledWith('user-1', 'teams', 'c1')
    expect(response.headers.get('location')).toContain('video=connected')
  })

  it('refuses a forged state, a missing code or a state for another provider', async () => {
    for (const [path, provider] of [
      ['/teams/callback?code=c1&state=s2', 'teams'],
      ['/teams/callback?state=s1', 'teams'],
      ['/zoom/callback?code=c1&state=s1', 'zoom'],
    ] as const) {
      const response = await callback.GET(
        withState(path, cookie),
        params(provider),
      )
      expect(response.headers.get('location')).toContain('video=error')
    }
    const bare = await callback.GET(
      request('/teams/callback?code=c1&state=s1'),
      params('teams'),
    )
    expect(bare.headers.get('location')).toContain('video=error')
    expect(video.connect).not.toHaveBeenCalled()
  })

  it('restarts a Zoom Marketplace install that arrives without a state', async () => {
    const response = await callback.GET(
      request('/zoom/callback?code=c1'),
      params('zoom'),
    )
    expect(response.headers.get('location')).toBe(
      'https://app.test/api/v1/booking/video/zoom/connect',
    )
    const teams = await callback.GET(
      request('/teams/callback?code=c1'),
      params('teams'),
    )
    expect(teams.headers.get('location')).toContain('video=error')
    expect(video.connect).not.toHaveBeenCalled()
  })

  it('names a personal Microsoft account and other failures', async () => {
    const path = '/teams/callback?code=c1&state=s1'
    video.connect.mockRejectedValueOnce(new UnsupportedVideoAccountError())
    const personal = await callback.GET(
      withState(path, cookie),
      params('teams'),
    )
    expect(personal.headers.get('location')).toContain('video=unsupported')
    video.connect.mockRejectedValueOnce(new Error('boom'))
    const broken = await callback.GET(withState(path, cookie), params('teams'))
    expect(broken.headers.get('location')).toContain('video=error')
  })

  it('checks the feature, the session and the plan', async () => {
    const path = '/teams/callback?code=c1&state=s1'
    vi.stubEnv('FEATURE_BOOKING', '')
    const off = await callback.GET(withState(path, cookie), params('teams'))
    expect(off.headers.get('location')).toBe('https://app.test/')
    vi.stubEnv('FEATURE_BOOKING', 'true')
    getUserIdFromRequest.mockResolvedValueOnce(null)
    const anonymous = await callback.GET(
      withState(path, cookie),
      params('teams'),
    )
    expect(anonymous.headers.get('location')).toContain('auth=required')
    entitlementsFor.mockResolvedValueOnce({ plan: 'free', entitlements: [] })
    const free = await callback.GET(withState(path, cookie), params('teams'))
    expect(free.headers.get('location')).toContain('video=error')
  })
})

describe('Zoom webhook', () => {
  const SECRET = 'hook-secret'

  function signed(payload: object): Request {
    const body = JSON.stringify(payload)
    const timestamp = String(Math.floor(Date.now() / 1000))
    const digest = createHmac('sha256', SECRET)
      .update(`v0:${timestamp}:${body}`)
      .digest('hex')
    return new Request('https://app.test/api/v1/booking/video-webhooks/zoom', {
      method: 'POST',
      headers: {
        'x-zm-request-timestamp': timestamp,
        'x-zm-signature': `v0=${digest}`,
      },
      body,
    })
  }

  beforeEach(() => {
    vi.stubEnv('ZOOM_WEBHOOK_SECRET', SECRET)
  })

  it('answers the URL validation challenge', async () => {
    const response = await zoomHook.POST(
      signed({
        event: 'endpoint.url_validation',
        payload: { plainToken: 'p' },
      }),
    )
    expect(await response.json()).toEqual({
      plainToken: 'p',
      encryptedToken: createHmac('sha256', SECRET).update('p').digest('hex'),
    })
  })

  it('drops the tokens when a host removes the app', async () => {
    const response = await zoomHook.POST(
      signed({ event: 'app_deauthorized', payload: { user_id: 'zu-1' } }),
    )
    expect(response.status).toBe(200)
    expect(video.revoke).toHaveBeenCalledWith('zoom', 'zu-1')
    await zoomHook.POST(signed({ event: 'meeting.started', payload: {} }))
    expect(video.revoke).toHaveBeenCalledTimes(1)
  })

  it('refuses an unsigned request', async () => {
    const response = await zoomHook.POST(
      new Request('https://app.test/x', { method: 'POST', body: '{}' }),
    )
    expect(response.status).toBe(401)
    vi.stubEnv('ZOOM_WEBHOOK_SECRET', '')
    const unset = await zoomHook.POST(signed({ event: 'app_deauthorized' }))
    expect(unset.status).toBe(401)
  })
})
