import * as Sentry from '@sentry/nextjs'
import { Redis } from '@upstash/redis'
import { WebhookSignatureError } from '@lifedeck/application'
import { log } from '@/server/api/logger'
import { appConfig } from '@/server/config'

// The URL is public, so anyone can send a bad signature: one report per
// provider per window keeps a flood from becoming a flood of alerts.
const QUIET_MS = 10 * 60_000
const COUNT_DAYS = 8
const COUNT_TTL_SECONDS = COUNT_DAYS * 24 * 60 * 60
const DAY_MS = 24 * 60 * 60_000
export const BILLING_PROVIDERS = ['stripe', 'asaas'] as const
const lastReport = new Map<string, number>()

let client: Redis | null | undefined

function getRedis(): Redis | null {
  if (client !== undefined) {
    return client
  }
  const { url, token } = appConfig().redis
  client = url && token ? new Redis({ url, token }) : null
  return client
}

export function rejectedWebhookKey(provider: string, now: number): string {
  const day = new Date(now).toISOString().slice(0, 10)
  return `lifedeck/webhook-rejected/${provider}/${day}`
}

// Every rejection is counted, including the ones the quiet window hides, so
// the report can say whether it stands for one delivery or a thousand.
async function countRejection(
  provider: string,
  now: number,
): Promise<number | null> {
  const redis = getRedis()
  if (!redis) {
    return null
  }
  try {
    const key = rejectedWebhookKey(provider, now)
    const count = await redis.incr(key)
    await redis.expire(key, COUNT_TTL_SECONDS)
    return count
  } catch {
    return null
  }
}

// A provider that keeps getting 401 pauses its queue and stops delivering. This
// is what raises that here, instead of only in the provider's own email.
export async function reportRejectedWebhook(
  provider: string,
  error: unknown,
  now = Date.now(),
): Promise<void> {
  if (!(error instanceof WebhookSignatureError)) {
    return
  }
  const rejectedToday = await countRejection(provider, now)
  const last = lastReport.get(provider)
  if (last !== undefined && now - last < QUIET_MS) {
    return
  }
  lastReport.set(provider, now)
  log('error', 'billing_webhook_rejected', { provider, rejectedToday })
  Sentry.captureMessage(`Billing webhook rejected: ${provider}`, {
    level: 'error',
    tags: { provider },
    extra: { rejectedToday },
    fingerprint: ['billing-webhook-rejected', provider],
  })
}

export type RejectedWebhookDay = {
  day: string
  provider: string
  rejected: number
}

// Every day a counter can still exist for, newest first, zeros included, so a
// quiet week reads as quiet and not as missing. Null when nothing is counting.
export async function readRejectedWebhooks(
  now = Date.now(),
): Promise<RejectedWebhookDay[] | null> {
  const redis = getRedis()
  if (!redis) {
    return null
  }
  const slots = Array.from({ length: COUNT_DAYS }, (_, back) =>
    BILLING_PROVIDERS.map(provider => ({
      provider,
      key: rejectedWebhookKey(provider, now - back * DAY_MS),
    })),
  ).flat()
  const counts = await redis.mget<(number | string | null)[]>(
    ...slots.map(slot => slot.key),
  )
  return slots.map(({ provider, key }, index) => ({
    day: key.slice(key.lastIndexOf('/') + 1),
    provider,
    rejected: Number(counts[index] ?? 0),
  }))
}

export function resetWebhookAlerts(): void {
  lastReport.clear()
  client = undefined
}
