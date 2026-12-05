import { z } from 'zod'

// A variable set to blank in the dashboard means "not set", never "".
const text = z.preprocess(
  value =>
    typeof value === 'string' && value.trim() ? value.trim() : undefined,
  z.string().optional(),
)

const numberOr = (fallback: number) =>
  z.preprocess(value => Number(value) || fallback, z.number())

const flag = z.preprocess(
  value => typeof value === 'string' && value.trim().toLowerCase() === 'true',
  z.boolean(),
)

const schema = z.object({
  NODE_ENV: text,
  // Not trimmed: the bytes are the signing key, and changing them signs
  // everyone out.
  AUTH_SECRET: z.string().optional(),
  BOOKING_LINK_SECRET: text,
  APP_URL: text,
  SENTRY_DSN: text,
  OTEL_EXPORTER_OTLP_ENDPOINT: text,
  OTEL_EXPORTER_OTLP_HEADERS: text,
  OTEL_SERVICE_NAME: text,
  UPSTASH_REDIS_REST_URL: text,
  UPSTASH_REDIS_REST_TOKEN: text,
  FEATURES_V2: flag,
  FEATURE_CALENDAR: flag,
  FEATURE_WHATSAPP: flag,
  FEATURE_BILLING: flag,
  FEATURE_PROACTIVE: flag,
  FEATURE_BOOKING: flag,
  OPENAI_API_KEY: text,
  OPENAI_MODEL_ID: text,
  GEMINI_PRO_MODEL_ID: text,
  ABRACODE_API_KEY: text,
  ABRACODE_FROM: text,
  ABRACODE_BASE_URL: text,
  ABRACODE_PHONE_NUMBER_ID: text,
  ABRACODE_WEBHOOK_SECRET: text,
  WHATSAPP_PHONE_NUMBER_ID: text,
  WHATSAPP_ACCESS_TOKEN: text,
  WHATSAPP_VERIFY_TOKEN: text,
  WHATSAPP_APP_SECRET: text,
  WHATSAPP_BOT_NUMBER: text,
  EXPO_ACCESS_TOKEN: text,
  BLOB_READ_WRITE_TOKEN: text,
  CALENDAR_TOKEN_KEY: text,
  GOOGLE_CALENDAR_WEBHOOK_TOKEN: text,
  ZOOM_WEBHOOK_SECRET: text,
  ANDROID_APP_SIGNING_SHA256: text,
  STRIPE_SECRET_KEY: text,
  STRIPE_WEBHOOK_SECRET: text,
  STRIPE_PRICE_PRO_MONTHLY: text,
  STRIPE_PRICE_PRO_ANNUAL: text,
  STRIPE_PRICE_PREMIUM_MONTHLY: text,
  STRIPE_PRICE_PREMIUM_ANNUAL: text,
  ASAAS_BASE_URL: text,
  ASAAS_API_KEY: text,
  ASAAS_WEBHOOK_TOKEN: text,
  ASAAS_VALUE_PRO_MONTHLY: text,
  ASAAS_VALUE_PRO_ANNUAL: text,
  ASAAS_VALUE_PREMIUM_MONTHLY: text,
  ASAAS_VALUE_PREMIUM_ANNUAL: text,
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
    production: env.NODE_ENV === 'production',
    release: env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7),
    appUrl: env.APP_URL,
    sentryDsn: env.SENTRY_DSN,
    // Assistant spans go to this collector as well when the endpoint is set.
    otel: {
      endpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
      headers: env.OTEL_EXPORTER_OTLP_HEADERS,
      serviceName: env.OTEL_SERVICE_NAME ?? 'lifedeck-web',
    },
    auth: { secret: env.AUTH_SECRET },
    redis: {
      url: env.UPSTASH_REDIS_REST_URL,
      token: env.UPSTASH_REDIS_REST_TOKEN,
    },
    features: {
      v2: env.FEATURES_V2,
      calendar: env.FEATURE_CALENDAR,
      whatsapp: env.FEATURE_WHATSAPP,
      billing: env.FEATURE_BILLING,
      proactive: env.FEATURE_PROACTIVE,
      booking: env.FEATURE_BOOKING,
    },
    whatsapp: {
      abracode: {
        apiKey: env.ABRACODE_API_KEY,
        from: env.ABRACODE_FROM,
        baseUrl: env.ABRACODE_BASE_URL,
        phoneNumberId: env.ABRACODE_PHONE_NUMBER_ID,
      },
      cloud: {
        phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
        accessToken: env.WHATSAPP_ACCESS_TOKEN,
      },
      abracodeWebhookSecret: env.ABRACODE_WEBHOOK_SECRET,
      verifyToken: env.WHATSAPP_VERIFY_TOKEN,
      appSecret: env.WHATSAPP_APP_SECRET,
      botNumber: env.WHATSAPP_BOT_NUMBER,
    },
    push: { expoAccessToken: env.EXPO_ACCESS_TOKEN },
    storage: { blobToken: env.BLOB_READ_WRITE_TOKEN },
    tokenCipher: { key: env.CALENDAR_TOKEN_KEY },
    booking: { linkSecret: env.BOOKING_LINK_SECRET },
    android: { signingFingerprints: env.ANDROID_APP_SIGNING_SHA256 },
    stripe: {
      secretKey: env.STRIPE_SECRET_KEY,
      webhookSecret: env.STRIPE_WEBHOOK_SECRET,
      prices: {
        PRO_MONTHLY: env.STRIPE_PRICE_PRO_MONTHLY,
        PRO_ANNUAL: env.STRIPE_PRICE_PRO_ANNUAL,
        PREMIUM_MONTHLY: env.STRIPE_PRICE_PREMIUM_MONTHLY,
        PREMIUM_ANNUAL: env.STRIPE_PRICE_PREMIUM_ANNUAL,
      },
    },
    asaas: {
      baseUrl: env.ASAAS_BASE_URL,
      apiKey: env.ASAAS_API_KEY,
      webhookToken: env.ASAAS_WEBHOOK_TOKEN,
      values: {
        PRO_MONTHLY: env.ASAAS_VALUE_PRO_MONTHLY,
        PRO_ANNUAL: env.ASAAS_VALUE_PRO_ANNUAL,
        PREMIUM_MONTHLY: env.ASAAS_VALUE_PREMIUM_MONTHLY,
        PREMIUM_ANNUAL: env.ASAAS_VALUE_PREMIUM_ANNUAL,
      },
    },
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
      geminiProModelId: env.GEMINI_PRO_MODEL_ID,
      openaiApiKey: env.OPENAI_API_KEY,
      openaiModelId: env.OPENAI_MODEL_ID,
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
      calendarWebhookToken: env.GOOGLE_CALENDAR_WEBHOOK_TOKEN,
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
      webhookSecret: env.ZOOM_WEBHOOK_SECRET,
    },
    microsoft: {
      clientId: env.MICROSOFT_CLIENT_ID,
      clientSecret: env.MICROSOFT_CLIENT_SECRET,
    },
  }
}

export type AppConfig = ReturnType<typeof loadConfig>

let cached: AppConfig | undefined

// Parsed once per process in production. Elsewhere the environment is read
// again, so a test or a dev server sees a variable it just changed.
export function appConfig(): AppConfig {
  if (process.env.NODE_ENV !== 'production') {
    return loadConfig()
  }
  cached ??= loadConfig()
  return cached
}
