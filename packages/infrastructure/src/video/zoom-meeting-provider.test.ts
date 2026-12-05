import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ZoomMeetingProvider } from '@/video/zoom-meeting-provider'

const CONFIG = {
  clientId: 'zoom-client',
  clientSecret: 'zoom-secret',
  redirectUri: 'https://app.test/api/v1/video/zoom/callback',
}
const INPUT = {
  title: 'Aula · João',
  startsAt: new Date('2026-12-01T13:00:00.000Z'),
  endsAt: new Date('2026-12-01T13:50:00.000Z'),
  timeZone: 'America/Sao_Paulo',
}

function reply(payload: unknown, status = 200) {
  return { ok: status < 300, status, json: async () => payload }
}

let fetchMock: ReturnType<typeof vi.fn>

function call(index: number) {
  const [url, init] = fetchMock.mock.calls[index] as [string, RequestInit]
  return { url, init, headers: init.headers as Record<string, string> }
}

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ZoomMeetingProvider', () => {
  const zoom = new ZoomMeetingProvider(CONFIG)

  it('builds the consent link', () => {
    const url = new URL(zoom.authUrl('state-1'))
    expect(url.origin + url.pathname).toBe('https://zoom.us/oauth/authorize')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      client_id: 'zoom-client',
      redirect_uri: CONFIG.redirectUri,
      state: 'state-1',
    })
  })

  it('exchanges a code and reads the account', async () => {
    fetchMock
      .mockResolvedValueOnce(
        reply({ access_token: 'a1', refresh_token: 'r1', expires_in: 3600 }),
      )
      .mockResolvedValueOnce(reply({ id: 'zu-1', email: 'ana@zoom.test' }))
    const tokens = await zoom.exchangeCode('code-1')
    expect(tokens).toMatchObject({
      accessToken: 'a1',
      refreshToken: 'r1',
      accountEmail: 'ana@zoom.test',
      externalAccountId: 'zu-1',
    })
    const token = call(0)
    expect(token.url).toBe('https://zoom.us/oauth/token')
    expect(token.headers.authorization).toBe(
      `Basic ${Buffer.from('zoom-client:zoom-secret').toString('base64')}`,
    )
    expect(String(token.init.body)).toContain('grant_type=authorization_code')
    expect(call(1).headers.authorization).toBe('Bearer a1')
  })

  it('keeps the old refresh token when Zoom sends none back', async () => {
    fetchMock.mockResolvedValueOnce(reply({ access_token: 'a2' }))
    const tokens = await zoom.refreshTokens('r1')
    expect(tokens).toMatchObject({ accessToken: 'a2', refreshToken: 'r1' })
    fetchMock.mockResolvedValueOnce(
      reply({ access_token: 'a3', refresh_token: 'r3' }),
    )
    expect((await zoom.refreshTokens('r2')).refreshToken).toBe('r3')
  })

  it('fails loudly when the token request is refused', async () => {
    fetchMock.mockResolvedValueOnce(reply({}, 401))
    await expect(zoom.refreshTokens('r1')).rejects.toThrow('zoom.us')
  })

  it('creates, moves and deletes a meeting', async () => {
    fetchMock.mockResolvedValueOnce(
      reply({ id: 881, join_url: 'https://zoom.us/j/881' }),
    )
    expect(await zoom.createMeeting('a1', INPUT)).toEqual({
      externalId: '881',
      joinUrl: 'https://zoom.us/j/881',
    })
    expect(JSON.parse(String(call(0).init.body))).toMatchObject({
      topic: 'Aula · João',
      type: 2,
      start_time: '2026-12-01T13:00:00Z',
      duration: 50,
      timezone: 'America/Sao_Paulo',
    })

    fetchMock.mockResolvedValueOnce(reply(null, 204))
    await zoom.updateMeeting('a1', '881', INPUT)
    expect(call(1)).toMatchObject({
      url: 'https://api.zoom.us/v2/meetings/881',
      init: { method: 'PATCH' },
    })

    fetchMock.mockResolvedValueOnce(reply(null, 404))
    await expect(zoom.deleteMeeting('a1', '881')).resolves.toBeUndefined()
  })

  it('throws when a meeting call fails or returns nothing', async () => {
    fetchMock.mockResolvedValueOnce(reply({}, 500))
    await expect(zoom.createMeeting('a1', INPUT)).rejects.toThrow('POST')
    fetchMock.mockResolvedValueOnce(reply(null, 204))
    await expect(zoom.createMeeting('a1', INPUT)).rejects.toThrow('no meeting')
    fetchMock.mockResolvedValueOnce(reply({}, 404))
    await expect(zoom.updateMeeting('a1', '1', INPUT)).rejects.toThrow('PATCH')
  })

  it('refreshes, then revokes the fresh access token', async () => {
    fetchMock
      .mockResolvedValueOnce(reply({ access_token: 'a2', refresh_token: 'r2' }))
      .mockResolvedValueOnce(reply({ status: 'success' }))

    await zoom.revokeGrant('r1')

    expect(String(call(0).init.body)).toContain('refresh_token=r1')
    expect(call(1).url).toBe('https://zoom.us/oauth/revoke')
    expect(String(call(1).init.body)).toBe('token=a2')
    expect(call(1).headers.authorization).toMatch(/^Basic /)
  })

  it('throws when Zoom refuses the revocation', async () => {
    fetchMock
      .mockResolvedValueOnce(reply({ access_token: 'a2' }))
      .mockResolvedValueOnce(reply({}, 500))

    await expect(zoom.revokeGrant('r1')).rejects.toThrow('revocation')
  })
})
