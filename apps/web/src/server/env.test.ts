// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { assertProductionEnv } from '@/server/env'

const VALID = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://user:pass@host/db',
  AUTH_SECRET: 'x'.repeat(32),
  NEXT_PUBLIC_SITE_URL: 'https://www.lifedeck.com.br',
  CRON_SECRET: 'cron-secret',
} satisfies NodeJS.ProcessEnv

describe('assertProductionEnv', () => {
  it('does nothing outside production', () => {
    expect(() => assertProductionEnv({ NODE_ENV: 'development' })).not.toThrow()
  })

  it('passes when every required var is present and valid', () => {
    expect(() => assertProductionEnv(VALID)).not.toThrow()
  })

  it('throws listing each missing variable in production', () => {
    expect(() => assertProductionEnv({ NODE_ENV: 'production' })).toThrow(
      /DATABASE_URL[\s\S]*AUTH_SECRET[\s\S]*NEXT_PUBLIC_SITE_URL[\s\S]*CRON_SECRET/,
    )
  })

  it('rejects an AUTH_SECRET shorter than 32 characters', () => {
    expect(() =>
      assertProductionEnv({ ...VALID, AUTH_SECRET: 'too-short' }),
    ).toThrow(/AUTH_SECRET must be at least 32 characters/)
  })

  it('rejects a non-absolute NEXT_PUBLIC_SITE_URL', () => {
    expect(() =>
      assertProductionEnv({
        ...VALID,
        NEXT_PUBLIC_SITE_URL: 'lifedeck.com.br',
      }),
    ).toThrow(/NEXT_PUBLIC_SITE_URL must be an absolute URL/)
  })

  const DEPLOYED = {
    ...VALID,
    VERCEL_ENV: 'production',
    UPSTASH_REDIS_REST_URL: 'https://redis.example.com',
    UPSTASH_REDIS_REST_TOKEN: 'token',
    RESEND_API_KEY: 'key',
    CALENDAR_TOKEN_KEY: 'key',
    GOOGLE_CALENDAR_WEBHOOK_TOKEN: 'token',
  } satisfies NodeJS.ProcessEnv

  it('passes on the live deployment when the stricter list is complete', () => {
    expect(() => assertProductionEnv(DEPLOYED)).not.toThrow()
  })

  it('refuses the live deployment without the services that have unsafe fallbacks', () => {
    expect(() =>
      assertProductionEnv({ ...VALID, VERCEL_ENV: 'production' }),
    ).toThrow(
      /UPSTASH_REDIS_REST_URL[\s\S]*UPSTASH_REDIS_REST_TOKEN[\s\S]*RESEND_API_KEY[\s\S]*CALENDAR_TOKEN_KEY[\s\S]*GOOGLE_CALENDAR_WEBHOOK_TOKEN/,
    )
  })

  it.each([
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
    'RESEND_API_KEY',
    'CALENDAR_TOKEN_KEY',
    'GOOGLE_CALENDAR_WEBHOOK_TOKEN',
  ])('names %s when only it is missing', name => {
    expect(() =>
      assertProductionEnv({ ...DEPLOYED, [name]: undefined }),
    ).toThrow(new RegExp(name))
  })

  it('keeps a preview deployment on the base list', () => {
    expect(() =>
      assertProductionEnv({ ...VALID, VERCEL_ENV: 'preview' }),
    ).not.toThrow()
  })

  it('takes the site URL of a preview from the host Vercel assigned', () => {
    const preview = {
      ...VALID,
      VERCEL_ENV: 'preview',
      NEXT_PUBLIC_SITE_URL: undefined,
    }

    expect(() =>
      assertProductionEnv({
        ...preview,
        VERCEL_URL: 'lifedeck-abc.vercel.app',
      }),
    ).not.toThrow()
    expect(() => assertProductionEnv(preview)).toThrow(/NEXT_PUBLIC_SITE_URL/)
  })

  it('does not derive the site URL outside a preview', () => {
    expect(() =>
      assertProductionEnv({
        ...VALID,
        NEXT_PUBLIC_SITE_URL: undefined,
        VERCEL_URL: 'lifedeck-abc.vercel.app',
      }),
    ).toThrow(/NEXT_PUBLIC_SITE_URL/)
  })
})
