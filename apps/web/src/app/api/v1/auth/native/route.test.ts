// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const claimNativeAuthCode = vi.fn()
const readSessionToken = vi.fn()
const getUser = vi.fn()

vi.mock('@/server/session/native-auth', () => ({
  claimNativeAuthCode: (code: string, verifier: string | null) =>
    claimNativeAuthCode(code, verifier),
}))
vi.mock('@/server/session/session', () => ({
  readSessionToken: (token: string) => readSessionToken(token),
}))
vi.mock('@/server/api/auth-guard', () => ({
  enforceAuthRateLimit: () => Promise.resolve(null),
}))
vi.mock('@/server/container', () => ({
  getContainer: () => ({ getUser }),
}))

const { POST } = await import('@/app/api/v1/auth/native/route')

function exchange(body: unknown): Promise<Response> {
  return POST(
    new Request('https://app.test/api/v1/auth/native', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )
}

beforeEach(() => {
  claimNativeAuthCode.mockReset().mockResolvedValue('jwt-token')
  readSessionToken.mockReset().mockResolvedValue('user-1')
  getUser.mockReset().mockResolvedValue({ id: 'user-1' })
})

describe('POST /api/v1/auth/native', () => {
  it('redeems the code with the verifier the app kept', async () => {
    const response = await exchange({ code: ' code-1 ', verifier: 'v-1' })

    expect(response.status).toBe(200)
    expect(claimNativeAuthCode).toHaveBeenCalledWith('code-1', 'v-1')
    expect(await response.json()).toMatchObject({ token: 'jwt-token' })
  })

  it('still redeems a code from a build that sends no verifier', async () => {
    await exchange({ code: 'code-1' })

    expect(claimNativeAuthCode).toHaveBeenCalledWith('code-1', null)
  })

  it('answers 401 when the code does not redeem', async () => {
    claimNativeAuthCode.mockResolvedValue(null)

    expect((await exchange({ code: 'code-1', verifier: 'bad' })).status).toBe(
      401,
    )
  })

  it('answers 422 without a code', async () => {
    expect((await exchange({ verifier: 'v-1' })).status).toBe(422)
  })
})
