import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UnsupportedVideoAccountError } from '@lifedeck/application'
import { TeamsMeetingProvider } from '@/video/teams-meeting-provider'

const CONFIG = {
  clientId: 'teams-client',
  clientSecret: 'teams-secret',
  redirectUri: 'https://app.test/api/v1/video/teams/callback',
}
const INPUT = {
  title: 'Aula · João',
  startsAt: new Date('2026-12-01T13:00:00.000Z'),
  endsAt: new Date('2026-12-01T13:50:00.000Z'),
  timeZone: 'UTC',
}

function reply(payload: unknown, status = 200) {
  return { ok: status < 300, status, json: async () => payload }
}

function idToken(claims: object): string {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url')
  return `header.${body}.signature`
}

let fetchMock: ReturnType<typeof vi.fn>

function call(index: number) {
  const [url, init] = fetchMock.mock.calls[index] as [string, RequestInit]
  return { url, init }
}

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('TeamsMeetingProvider', () => {
  const teams = new TeamsMeetingProvider(CONFIG)

  it('asks for offline access and online meetings', () => {
    const url = new URL(teams.authUrl('state-1'))
    expect(url.pathname).toBe('/common/oauth2/v2.0/authorize')
    expect(url.searchParams.get('scope')).toBe(
      'openid offline_access User.Read OnlineMeetings.ReadWrite',
    )
    expect(url.searchParams.get('state')).toBe('state-1')
  })

  it('connects a work account and labels it with its mail', async () => {
    fetchMock
      .mockResolvedValueOnce(
        reply({
          access_token: 'a1',
          refresh_token: 'r1',
          expires_in: 3600,
          id_token: idToken({ tid: 'work-tenant' }),
        }),
      )
      .mockResolvedValueOnce(
        reply({ id: 'ms-1', mail: null, userPrincipalName: 'ana@corp.test' }),
      )
    expect(await teams.exchangeCode('code-1')).toMatchObject({
      accessToken: 'a1',
      refreshToken: 'r1',
      accountEmail: 'ana@corp.test',
      externalAccountId: 'ms-1',
    })
    expect(String(call(0).init.body)).toContain('client_secret=teams-secret')
  })

  it('refuses a personal Microsoft account', async () => {
    fetchMock.mockResolvedValueOnce(
      reply({
        access_token: 'a1',
        id_token: idToken({ tid: '9188040d-6c67-4c5b-b112-36a304b66dad' }),
      }),
    )
    await expect(teams.exchangeCode('code-1')).rejects.toBeInstanceOf(
      UnsupportedVideoAccountError,
    )
  })

  it('treats a missing or unreadable id token as a work account', async () => {
    fetchMock
      .mockResolvedValueOnce(reply({ access_token: 'a1', id_token: 'x.%%%.y' }))
      .mockResolvedValueOnce(reply({ id: 'ms-1', mail: 'ana@corp.test' }))
      .mockResolvedValueOnce(reply({ access_token: 'a2' }))
      .mockResolvedValueOnce(reply({ id: 'ms-1' }))
    expect((await teams.exchangeCode('c1')).accountEmail).toBe('ana@corp.test')
    expect((await teams.exchangeCode('c2')).accountEmail).toBeNull()
  })

  it('rotates the refresh token', async () => {
    fetchMock.mockResolvedValueOnce(
      reply({ access_token: 'a2', refresh_token: 'r2' }),
    )
    expect(await teams.refreshTokens('r1')).toMatchObject({
      accessToken: 'a2',
      refreshToken: 'r2',
    })
  })

  it('creates, moves and deletes an online meeting', async () => {
    fetchMock.mockResolvedValueOnce(
      reply({ id: 'mtg-1', joinWebUrl: 'https://teams.microsoft.com/l/1' }),
    )
    expect(await teams.createMeeting('a1', INPUT)).toEqual({
      externalId: 'mtg-1',
      joinUrl: 'https://teams.microsoft.com/l/1',
    })
    expect(JSON.parse(String(call(0).init.body))).toEqual({
      subject: 'Aula · João',
      startDateTime: '2026-12-01T13:00:00.000Z',
      endDateTime: '2026-12-01T13:50:00.000Z',
    })
    fetchMock.mockResolvedValueOnce(reply(null, 204))
    await teams.updateMeeting('a1', 'mtg-1', INPUT)
    expect(call(1).url).toBe(
      'https://graph.microsoft.com/v1.0/me/onlineMeetings/mtg-1',
    )
    fetchMock.mockResolvedValueOnce(reply(null, 204))
    await teams.deleteMeeting('a1', 'mtg-1')
    expect(call(2).init.method).toBe('DELETE')
    fetchMock.mockResolvedValueOnce(reply(null, 204))
    await expect(teams.createMeeting('a1', INPUT)).rejects.toThrow('no meeting')
  })
})
