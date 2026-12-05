import { afterEach, describe, expect, it, vi } from 'vitest'
import { GoogleOAuthProvider } from '@/auth/google-oauth-provider'

const provider = new GoogleOAuthProvider({
  clientId: 'client-id',
  clientSecret: 'client-secret',
  redirectUri: 'https://lifedeck.test/api/v1/auth/google/callback',
})

const json = (body: unknown, ok = true) => ({ ok, json: async () => body })

function stubFetch(...responses: unknown[]) {
  const fetchMock = vi.fn()
  for (const response of responses) {
    fetchMock.mockResolvedValueOnce(response)
  }
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('GoogleOAuthProvider', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('builds the consent URL with the state and the least scope', () => {
    const url = new URL(provider.getAuthorizationUrl('state-1'))

    expect(url.origin + url.pathname).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth',
    )
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'client-id',
      redirect_uri: 'https://lifedeck.test/api/v1/auth/google/callback',
      response_type: 'code',
      scope: 'openid email profile',
      state: 'state-1',
      access_type: 'online',
      prompt: 'select_account',
    })
  })

  it('exchanges the code and reads the profile with the token it got', async () => {
    const fetchMock = stubFetch(
      json({ access_token: 'access-1' }),
      json({
        email: 'ana@example.com',
        name: 'Ana',
        email_verified: true,
        picture: 'https://photos.test/ana.png',
      }),
    )

    const profile = await provider.exchangeCode('code-1')

    expect(profile).toEqual({
      email: 'ana@example.com',
      displayName: 'Ana',
      emailVerified: true,
      avatarUrl: 'https://photos.test/ana.png',
    })
    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0]!
    expect(tokenUrl).toBe('https://oauth2.googleapis.com/token')
    expect(Object.fromEntries(tokenInit.body)).toMatchObject({
      code: 'code-1',
      client_secret: 'client-secret',
      grant_type: 'authorization_code',
    })
    expect(fetchMock.mock.calls[1]![1].headers.authorization).toBe(
      'Bearer access-1',
    )
  })

  it('treats a profile without a verified flag, name or picture as bare', async () => {
    stubFetch(json({ access_token: 'a' }), json({ email: 'ana@example.com' }))

    expect(await provider.exchangeCode('code-1')).toEqual({
      email: 'ana@example.com',
      displayName: '',
      emailVerified: false,
      avatarUrl: null,
    })
  })

  it('fails when Google refuses the code', async () => {
    stubFetch(json({}, false))

    await expect(provider.exchangeCode('bad')).rejects.toThrow(
      'Failed to exchange the Google authorization code.',
    )
  })

  it('fails when the profile cannot be loaded', async () => {
    stubFetch(json({ access_token: 'a' }), json({}, false))

    await expect(provider.exchangeCode('code-1')).rejects.toThrow(
      'Failed to load the Google profile.',
    )
  })
})
