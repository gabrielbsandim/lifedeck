import { z } from 'zod'

// A variable set to blank in the dashboard means "not set", never "".
const text = z.preprocess(
  value =>
    typeof value === 'string' && value.trim() ? value.trim() : undefined,
  z.string().optional(),
)

const numberOr = (fallback: number) =>
  z.preprocess(value => Number(value) || fallback, z.number())

const schema = z.object({
  VERCEL_GIT_COMMIT_SHA: text,
  QSTASH_TOKEN: text,
  QSTASH_URL: text,
  CRON_SECRET: text,
  NUDGE_HOUR: numberOr(18),
  PROACTIVE_DAILY_CAP: numberOr(3),
  AUDIT_RETENTION_DAYS: numberOr(365),
  GEMINI_API_KEY: text,
  GEMINI_MODEL_ID: text,
  AI_MODEL: text,
  RESEND_API_KEY: text,
  EMAIL_FROM: text,
  GOOGLE_CLIENT_ID: text,
  GOOGLE_CLIENT_SECRET: text,
  GOOGLE_REDIRECT_URI: text,
  GOOGLE_CALENDAR_REDIRECT_URI: text,
  APPLE_SIGNIN_KEY_ID: text,
  // Not trimmed: a PEM is stored with its newlines escaped.
  APPLE_SIGNIN_PRIVATE_KEY: z.string().optional(),
  APPLE_CALDAV_BASE_URL: text,
  CALCOM_API_BASE_URL: text,
  ZOOM_CLIENT_ID: text,
  ZOOM_CLIENT_SECRET: text,
  MICROSOFT_CLIENT_ID: text,
  MICROSOFT_CLIENT_SECRET: text,
})

// Everything here is optional on purpose: each missing value turns one
// integration off. What a deploy cannot run without is assertProductionEnv's.
export function loadConfig(source: NodeJS.ProcessEnv = process.env) {
  const env = schema.parse(source)
  return {
    release: env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7),
    jobs: {
      qstashToken: env.QSTASH_TOKEN,
      // QStash is multi-region and the default host is EU, so a US token
      // needs QSTASH_URL.
      qstashUrl: env.QSTASH_URL ?? 'https://qstash.upstash.io',
      cronSecret: env.CRON_SECRET,
    },
    proactive: {
      nudgeHour: env.NUDGE_HOUR,
      dailyCap: env.PROACTIVE_DAILY_CAP,
    },
    audit: { retentionDays: env.AUDIT_RETENTION_DAYS },
    ai: {
      geminiApiKey: env.GEMINI_API_KEY,
      geminiModelId: env.GEMINI_MODEL_ID,
      gatewayModel: env.AI_MODEL,
    },
    email: {
      resendApiKey: env.RESEND_API_KEY,
      from: env.EMAIL_FROM,
    },
    google: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      authRedirectUri: env.GOOGLE_REDIRECT_URI,
      calendarRedirectUri: env.GOOGLE_CALENDAR_REDIRECT_URI,
    },
    apple: {
      signInKeyId: env.APPLE_SIGNIN_KEY_ID,
      signInPrivateKey: env.APPLE_SIGNIN_PRIVATE_KEY?.replace(/\\n/g, '\n'),
      caldavBaseUrl: env.APPLE_CALDAV_BASE_URL,
    },
    calcom: { apiBaseUrl: env.CALCOM_API_BASE_URL },
    zoom: {
      clientId: env.ZOOM_CLIENT_ID,
      clientSecret: env.ZOOM_CLIENT_SECRET,
    },
    microsoft: {
      clientId: env.MICROSOFT_CLIENT_ID,
      clientSecret: env.MICROSOFT_CLIENT_SECRET,
    },
  }
}

export type AppConfig = ReturnType<typeof loadConfig>
