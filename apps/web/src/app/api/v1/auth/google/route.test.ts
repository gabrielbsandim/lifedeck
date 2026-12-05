// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/server/container', () => ({
  getContainer: () => ({
    getGoogleAuthUrl: (state: string) =>
      `https://accounts.google.test/auth?state=${state}`,
  }),
}))

const { GET } = await import('@/app/api/v1/auth/google/route')

const TICKET = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'

function start(query: string): Promise<Response> {
  return GET(new Request(`https://app.test/api/v1/auth/google${query}`))
}

function cookie(response: Response, name: string): string | null {
  const header = response.headers.get('set-cookie') ?? ''
  const match = new RegExp(`${name}=([^;]*)`).exec(header)
  return match?.[1] ?? null
}

describe('GET /api/v1/auth/google', () => {
  it('redirects to Google with a state cookie and no ticket cookie', async () => {
    const response = await start('')
    expect(response.status).toBe(307)
    expect(cookie(response, 'lifedeck_oauth_state')).toBeTruthy()
    expect(cookie(response, 'lifedeck_guest_claim')).toBeNull()
  })

  it('binds a native sign-in to the challenge the app sent', async () => {
    const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
    const bound = await start(`?platform=native&challenge=${challenge}`)
    expect(cookie(bound, 'lifedeck_oauth_state')).toContain(
      `.${challenge}.native`,
    )

    const malformed = await start('?platform=native&challenge=nope')
    expect(cookie(malformed, 'lifedeck_oauth_state')).not.toContain('nope')
  })

  it('marks the state as native', async () => {
    const response = await start('?platform=native')
    expect(cookie(response, 'lifedeck_oauth_state')).toMatch(/\.native$/)
    expect(response.headers.get('location')).toContain('.native')
  })

  it('keeps the ticket in a cookie and out of the Google URL', async () => {
    const response = await start(`?platform=native&ticket=${TICKET}`)
    expect(cookie(response, 'lifedeck_guest_claim')).toBe(TICKET)
    expect(response.headers.get('location')).not.toContain(TICKET)
  })

  it('ignores a malformed ticket', async () => {
    const response = await start('?platform=native&ticket=../x')
    expect(cookie(response, 'lifedeck_guest_claim')).toBeNull()
  })

  it('ignores a ticket on the web flow', async () => {
    const response = await start(`?ticket=${TICKET}`)
    expect(cookie(response, 'lifedeck_guest_claim')).toBeNull()
  })
})
