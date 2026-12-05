// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

const BARE = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/lifedeck',
  AUTH_SECRET: 'x'.repeat(32),
}

const CONFIGURED = {
  ...BARE,
  NEXT_PUBLIC_SITE_URL: 'https://lifedeck.test',
  CRON_SECRET: 'cron-secret',
  QSTASH_TOKEN: 'qstash-token',
  UPSTASH_REDIS_REST_URL: 'https://redis.lifedeck.test',
  UPSTASH_REDIS_REST_TOKEN: 'redis-token',
  RESEND_API_KEY: 're_test',
  GEMINI_API_KEY: 'gemini-key',
  OPENAI_API_KEY: 'openai-key',
  GOOGLE_CLIENT_ID: 'google-id',
  GOOGLE_CLIENT_SECRET: 'google-secret',
  ZOOM_CLIENT_ID: 'zoom-id',
  ZOOM_CLIENT_SECRET: 'zoom-secret',
  MICROSOFT_CLIENT_ID: 'teams-id',
  MICROSOFT_CLIENT_SECRET: 'teams-secret',
  APPLE_SIGNIN_KEY_ID: 'apple-key-id',
  APPLE_SIGNIN_PRIVATE_KEY: 'apple-private-key',
  CALENDAR_TOKEN_KEY: 'k'.repeat(32),
  WHATSAPP_ACCESS_TOKEN: 'wa-token',
  WHATSAPP_PHONE_NUMBER_ID: '1234567890',
  BOOKING_LINK_SECRET: 's'.repeat(32),
}

async function buildWith(env: Record<string, string>) {
  vi.resetModules()
  vi.unstubAllEnvs()
  for (const [name, value] of Object.entries(env)) {
    vi.stubEnv(name, value)
  }
  const { getContainer } = await import('@/server/container')
  return getContainer()
}

function unresolved(members: object): string[] {
  return Object.entries(members)
    .filter(([, value]) => value === undefined || value === null)
    .map(([name]) => name)
}

describe('container', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it.each([
    ['only the required variables', BARE],
    ['every optional adapter configured', CONFIGURED],
  ])('resolves every member with %s', async (_, env) => {
    const container = await buildWith(env)

    expect(unresolved(container)).toEqual([])
    expect(unresolved(container.booking)).toEqual([])
    expect(unresolved(container.booking.video)).toEqual([])
  })

  it('exposes a stable surface', async () => {
    const container = await buildWith(BARE)

    expect(Object.keys(container).sort()).toMatchSnapshot('container')
    expect(Object.keys(container.booking).sort()).toMatchSnapshot('booking')
  })

  it('builds once and hands back the same instance', async () => {
    const first = await buildWith(BARE)
    const { getContainer } = await import('@/server/container')

    expect(getContainer()).toBe(first)
  })
})
