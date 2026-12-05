import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MeetMeetingProvider } from '@/video/meet-meeting-provider'

const CONFIG = {
  clientId: 'meet-client',
  clientSecret: 'meet-secret',
  redirectUri: 'https://app.test/api/v1/booking/video/meet/callback',
}

function reply(payload: unknown, status = 200) {
  return { ok: status < 300, status, json: async () => payload }
}

function idToken(claims: object): string {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url')
  return `header.${body}.signature`
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('MeetMeetingProvider', () => {
  const meet = new MeetMeetingProvider(CONFIG)

  it('asks only for the Meet space scope, offline', () => {
    const url = new URL(meet.authUrl('st'))
    expect(url.searchParams.get('scope')).toBe(
      'openid email https://www.googleapis.com/auth/meetings.space.created',
    )
    expect(url.searchParams.get('access_type')).toBe('offline')
    expect(url.searchParams.get('state')).toBe('st')
  })

  it('reads the account from the id token on connect', async () => {
    fetchMock.mockResolvedValueOnce(
      reply({
        access_token: 'at',
        refresh_token: 'rt',
        expires_in: 3600,
        id_token: idToken({ sub: 'g-1', email: 'ana@gmail.com' }),
      }),
    )
    const tokens = await meet.exchangeCode('code')
    expect(tokens).toMatchObject({
      accessToken: 'at',
      refreshToken: 'rt',
      accountEmail: 'ana@gmail.com',
      externalAccountId: 'g-1',
    })
    const body = String((fetchMock.mock.calls[0]![1] as RequestInit).body)
    expect(body).toContain('client_secret=meet-secret')
  })

  it('survives a missing or broken id token', async () => {
    fetchMock.mockResolvedValueOnce(reply({ access_token: 'at' }))
    expect(await meet.exchangeCode('code')).toMatchObject({
      accountEmail: null,
      externalAccountId: '',
      refreshToken: '',
    })
    fetchMock.mockResolvedValueOnce(
      reply({ access_token: 'at', id_token: 'a.%%%.c' }),
    )
    expect((await meet.exchangeCode('code')).accountEmail).toBeNull()
  })

  it('keeps the refresh token when Google sends none', async () => {
    fetchMock.mockResolvedValueOnce(reply({ access_token: 'new' }))
    expect(await meet.refreshTokens('rt')).toMatchObject({
      accessToken: 'new',
      refreshToken: 'rt',
    })
  })

  it('creates an open space and treats move and delete as no-ops', async () => {
    fetchMock.mockResolvedValueOnce(
      reply({
        name: 'spaces/abc',
        meetingUri: 'https://meet.google.com/abc-defg-hij',
      }),
    )
    expect(await meet.createMeeting('at')).toEqual({
      externalId: 'spaces/abc',
      joinUrl: 'https://meet.google.com/abc-defg-hij',
    })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://meet.googleapis.com/v2/spaces')
    expect(JSON.parse(String(init.body))).toEqual({
      config: { accessType: 'OPEN' },
    })
    await meet.updateMeeting()
    await meet.deleteMeeting()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('fails loudly on an empty create reply', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 204,
      json: async () => null,
    })
    await expect(meet.createMeeting('at')).rejects.toThrow('no space')
  })

  it('revokes the grant at Google', async () => {
    fetchMock.mockResolvedValueOnce(reply({}))

    await meet.revokeGrant('refresh-1')

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://oauth2.googleapis.com/revoke')
    expect(String(init.body)).toBe('token=refresh-1')
  })
})
