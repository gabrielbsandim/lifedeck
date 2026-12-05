import { describe, expect, it } from 'vitest'
import { loadConfig } from '@/server/config'

const env = (values: Record<string, string>) =>
  ({ NODE_ENV: 'test', ...values }) as NodeJS.ProcessEnv

describe('loadConfig', () => {
  it('loads an empty environment with every integration off', () => {
    const config = loadConfig(env({}))

    expect(config.jobs).toEqual({
      qstashToken: undefined,
      qstashUrl: 'https://qstash.upstash.io',
      cronSecret: undefined,
    })
    expect(config.proactive).toEqual({ nudgeHour: 18, dailyCap: 3 })
    expect(config.audit).toEqual({ retentionDays: 365 })
    expect(config.release).toBeUndefined()
    expect(config.email.resendApiKey).toBeUndefined()
  })

  it('trims values and reads a blank one as not set', () => {
    const config = loadConfig(
      env({ QSTASH_TOKEN: '  token  ', CRON_SECRET: '   ', EMAIL_FROM: '' }),
    )

    expect(config.jobs.qstashToken).toBe('token')
    expect(config.jobs.cronSecret).toBeUndefined()
    expect(config.email.from).toBeUndefined()
  })

  it('reads numbers and falls back on anything that is not one', () => {
    expect(
      loadConfig(env({ NUDGE_HOUR: ' 20 ', PROACTIVE_DAILY_CAP: 'many' }))
        .proactive,
    ).toEqual({ nudgeHour: 20, dailyCap: 3 })
  })

  it('leaves the span export off until a collector is named', () => {
    expect(loadConfig(env({})).otel).toEqual({
      endpoint: undefined,
      headers: undefined,
      serviceName: 'lifedeck-web',
    })
    expect(
      loadConfig(
        env({
          OTEL_EXPORTER_OTLP_ENDPOINT: 'https://collector.test',
          OTEL_EXPORTER_OTLP_HEADERS: 'x-key=1',
          OTEL_SERVICE_NAME: 'lifedeck-preview',
        }),
      ).otel,
    ).toEqual({
      endpoint: 'https://collector.test',
      headers: 'x-key=1',
      serviceName: 'lifedeck-preview',
    })
  })

  it('shortens the commit sha to the release tag', () => {
    expect(
      loadConfig(env({ VERCEL_GIT_COMMIT_SHA: '0123456789abcdef' })).release,
    ).toBe('0123456')
  })

  it('restores the newlines of the Apple private key', () => {
    const config = loadConfig(
      env({ APPLE_SIGNIN_PRIVATE_KEY: 'line-1\\nline-2\\n' }),
    )

    expect(config.apple.signInPrivateKey).toBe('line-1\nline-2\n')
  })

  it('groups what each integration needs', () => {
    const config = loadConfig(
      env({
        QSTASH_URL: 'https://qstash-us.test',
        GEMINI_API_KEY: 'gemini',
        GEMINI_MODEL_ID: 'flash',
        AI_MODEL: 'gateway/model',
        RESEND_API_KEY: 're_1',
        GOOGLE_CLIENT_ID: 'g-id',
        GOOGLE_CLIENT_SECRET: 'g-secret',
        GOOGLE_REDIRECT_URI: 'https://a.test/auth',
        GOOGLE_CALENDAR_REDIRECT_URI: 'https://a.test/calendar',
        APPLE_SIGNIN_KEY_ID: 'key-id',
        APPLE_CALDAV_BASE_URL: 'https://caldav.test',
        CALCOM_API_BASE_URL: 'https://cal.test',
        ZOOM_CLIENT_ID: 'z-id',
        ZOOM_CLIENT_SECRET: 'z-secret',
        MICROSOFT_CLIENT_ID: 'm-id',
        MICROSOFT_CLIENT_SECRET: 'm-secret',
      }),
    )

    expect(config).toMatchObject({
      jobs: { qstashUrl: 'https://qstash-us.test' },
      ai: {
        geminiApiKey: 'gemini',
        geminiModelId: 'flash',
        gatewayModel: 'gateway/model',
      },
      email: { resendApiKey: 're_1' },
      google: {
        clientId: 'g-id',
        clientSecret: 'g-secret',
        authRedirectUri: 'https://a.test/auth',
        calendarRedirectUri: 'https://a.test/calendar',
      },
      apple: { signInKeyId: 'key-id', caldavBaseUrl: 'https://caldav.test' },
      calcom: { apiBaseUrl: 'https://cal.test' },
      zoom: { clientId: 'z-id', clientSecret: 'z-secret' },
      microsoft: { clientId: 'm-id', clientSecret: 'm-secret' },
    })
  })
})
