import * as Sentry from '@sentry/nextjs'
import { WebhookSignatureError } from '@lifedeck/application'
import { log } from '@/server/api/logger'

// The URL is public, so anyone can send a bad signature: one report per
// provider per window keeps a flood from becoming a flood of alerts.
const QUIET_MS = 10 * 60_000
const lastReport = new Map<string, number>()

// A provider that keeps getting 401 pauses its queue and stops delivering. This
// is what raises that here, instead of only in the provider's own email.
export function reportRejectedWebhook(
  provider: string,
  error: unknown,
  now = Date.now(),
): void {
  if (!(error instanceof WebhookSignatureError)) {
    return
  }
  const last = lastReport.get(provider)
  if (last !== undefined && now - last < QUIET_MS) {
    return
  }
  lastReport.set(provider, now)
  log('error', 'billing_webhook_rejected', { provider })
  Sentry.captureMessage(`Billing webhook rejected: ${provider}`, {
    level: 'error',
    tags: { provider },
    fingerprint: ['billing-webhook-rejected', provider],
  })
}

export function resetWebhookAlerts(): void {
  lastReport.clear()
}
