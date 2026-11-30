import { createHmac, timingSafeEqual } from 'node:crypto'

const MAX_SKEW_MS = 5 * 60_000

function hmac(secret: string, message: string): string {
  return createHmac('sha256', secret).update(message).digest('hex')
}

// Zoom signs `v0:{timestamp}:{raw body}` with the app's secret token; a stale
// timestamp is refused so a captured request cannot be replayed later.
export function verifyZoomSignature(input: {
  secret: string
  timestamp: string | null
  signature: string | null
  body: string
  now?: number
}): boolean {
  const sentAt = Number(input.timestamp) * 1000
  const now = input.now ?? Date.now()
  if (!input.signature || !Number.isFinite(sentAt) || !input.secret) {
    return false
  }
  if (Math.abs(now - sentAt) > MAX_SKEW_MS) {
    return false
  }
  const expected = Buffer.from(
    `v0=${hmac(input.secret, `v0:${input.timestamp}:${input.body}`)}`,
  )
  const given = Buffer.from(input.signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

// The challenge Zoom sends when the endpoint URL is saved or revalidated.
export function zoomUrlValidation(secret: string, plainToken: string) {
  return { plainToken, encryptedToken: hmac(secret, plainToken) }
}
