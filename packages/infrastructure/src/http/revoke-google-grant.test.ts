import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { revokeGoogleGrant } from '@/http/revoke-google-grant'

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('revokeGoogleGrant', () => {
  it('posts the token to the revocation endpoint', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200 })

    await revokeGoogleGrant('refresh-1')

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://oauth2.googleapis.com/revoke')
    expect(init.method).toBe('POST')
    expect(String(init.body)).toBe('token=refresh-1')
  })

  it('takes a token Google no longer knows as revoked', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400 })

    await expect(revokeGoogleGrant('gone')).resolves.toBeUndefined()
  })

  it('throws on any other failure', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503 })

    await expect(revokeGoogleGrant('refresh-1')).rejects.toThrow('503')
  })
})
