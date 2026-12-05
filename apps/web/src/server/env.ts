import { z } from 'zod'

// Fail fast at server boot when a production deploy is missing a variable the
// app cannot work without. Without this, a missing DATABASE_URL/AUTH_SECRET
// deploys "green" and then every request 500s at runtime with a confusing
// error; a missing CRON_SECRET silently disables every scheduled job; a missing
// NEXT_PUBLIC_SITE_URL points share/email/OAuth links at the ephemeral
// deployment host. One loud error at boot beats a dozen silent failures later.
const productionEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  AUTH_SECRET: z.string().min(32, 'AUTH_SECRET must be at least 32 characters'),
  NEXT_PUBLIC_SITE_URL: z
    .string()
    .url('NEXT_PUBLIC_SITE_URL must be an absolute URL'),
  CRON_SECRET: z.string().min(1, 'CRON_SECRET is required'),
})

// Each of these has a fallback that is right for a laptop and wrong for real
// users: no rate limit, an in-memory turn lock and conversation store, reset
// codes written to the log, calendar tokens that cannot be decrypted.
const deployedEnvSchema = productionEnvSchema.extend({
  UPSTASH_REDIS_REST_URL: z
    .string()
    .url('UPSTASH_REDIS_REST_URL must be an absolute URL'),
  UPSTASH_REDIS_REST_TOKEN: z
    .string()
    .min(1, 'UPSTASH_REDIS_REST_TOKEN is required'),
  RESEND_API_KEY: z.string().min(1, 'RESEND_API_KEY is required'),
  CALENDAR_TOKEN_KEY: z.string().min(1, 'CALENDAR_TOKEN_KEY is required'),
  GOOGLE_CALENDAR_WEBHOOK_TOKEN: z
    .string()
    .min(1, 'GOOGLE_CALENDAR_WEBHOOK_TOKEN is required'),
})

// A preview gets a new host on every deploy, so its site URL is the one Vercel
// assigned unless the variable says otherwise.
function withPreviewSiteUrl(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const derivable =
    source.VERCEL_ENV === 'preview' &&
    !source.NEXT_PUBLIC_SITE_URL &&
    Boolean(source.VERCEL_URL)
  if (!derivable) {
    return source
  }
  return { ...source, NEXT_PUBLIC_SITE_URL: `https://${source.VERCEL_URL}` }
}

export function assertProductionEnv(
  source: NodeJS.ProcessEnv = process.env,
): void {
  if (source.NODE_ENV !== 'production') {
    return
  }
  // A local `next start` and the e2e run are production builds with no real
  // users behind them, so only the live deployment gets the stricter list.
  const schema =
    source.VERCEL_ENV === 'production' ? deployedEnvSchema : productionEnvSchema
  const result = schema.safeParse(withPreviewSiteUrl(source))
  if (result.success) {
    return
  }
  const issues = result.error.issues
    .map(issue => `- ${issue.path.join('.')}: ${issue.message}`)
    .join('\n')
  throw new Error(
    `Invalid production environment. Fix these before deploying:\n${issues}`,
  )
}
