import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'
import { log } from '@/server/api/logger'

type WindowSpec = `${number} s`

type LimiterConfig = {
  requests: number
  window: WindowSpec
  prefix: string
  failClosed?: boolean
}

const API_LIMIT: LimiterConfig = {
  requests: 60,
  window: '60 s',
  prefix: 'lifedeck/ratelimit/api',
}

// Credential endpoints refuse while Redis is down: failing open there would
// hand a password or code guesser an unlimited budget for the whole outage.
const AUTH_LIMIT: LimiterConfig = {
  requests: 8,
  window: '300 s',
  prefix: 'lifedeck/ratelimit/auth',
  failClosed: true,
}

const SESSION_LIMIT: LimiterConfig = {
  requests: 240,
  window: '60 s',
  prefix: 'lifedeck/ratelimit/session',
}

const GENERATE_LIMIT: LimiterConfig = {
  requests: 6,
  window: '60 s',
  prefix: 'lifedeck/ratelimit/generate',
}

const WHATSAPP_LIMIT: LimiterConfig = {
  requests: 10,
  window: '60 s',
  prefix: 'lifedeck/ratelimit/whatsapp',
}

const GUEST_LIMIT: LimiterConfig = {
  requests: 5,
  window: '60 s',
  prefix: 'lifedeck/ratelimit/guest',
}

const ASSISTANT_LIMIT: LimiterConfig = {
  requests: 15,
  window: '60 s',
  prefix: 'lifedeck/ratelimit/assistant',
}

// Unauthenticated endpoints (shared boards, web vitals), keyed by client IP.
const PUBLIC_LIMIT: LimiterConfig = {
  requests: 60,
  window: '60 s',
  prefix: 'lifedeck/ratelimit/public',
}

// Public booking: slot lookups per IP, and booking requests per IP and per
// client email so one address cannot be flooded with confirmations.
const BOOKING_SLOTS_LIMIT: LimiterConfig = {
  requests: 60,
  window: '60 s',
  prefix: 'lifedeck/ratelimit/booking-slots',
}

const BOOKING_REQUEST_LIMIT: LimiterConfig = {
  requests: 5,
  window: '600 s',
  prefix: 'lifedeck/ratelimit/booking-request',
}

// Each call creates a charge at the payment provider or sends a pairing code.
const CHECKOUT_LIMIT: LimiterConfig = {
  requests: 5,
  window: '600 s',
  prefix: 'lifedeck/ratelimit/checkout',
}

const PAIRING_LIMIT: LimiterConfig = {
  requests: 5,
  window: '600 s',
  prefix: 'lifedeck/ratelimit/pairing',
}

export type RateLimitResult = {
  ok: boolean
  limit: number
  remaining: number
  reset: number
  unavailable?: boolean
}

const limiters = new Map<string, Ratelimit | null>()

function getLimiter(config: LimiterConfig): Ratelimit | null {
  const cached = limiters.get(config.prefix)
  if (cached !== undefined) {
    return cached
  }
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) {
    limiters.set(config.prefix, null)
    return null
  }
  const limiter = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.slidingWindow(config.requests, config.window),
    prefix: config.prefix,
    analytics: false,
  })
  limiters.set(config.prefix, limiter)
  return limiter
}

async function check(
  config: LimiterConfig,
  identifier: string,
): Promise<RateLimitResult> {
  const active = getLimiter(config)
  const open: RateLimitResult = {
    ok: true,
    limit: config.requests,
    remaining: config.requests,
    reset: 0,
  }
  if (!active) {
    return open
  }
  try {
    const result = await active.limit(identifier)
    return {
      ok: result.success,
      limit: result.limit,
      remaining: result.remaining,
      reset: result.reset,
    }
  } catch (error) {
    log('error', 'rate limit check failed', {
      prefix: config.prefix,
      failClosed: config.failClosed === true,
      error: error instanceof Error ? error.message : String(error),
    })
    if (config.failClosed) {
      return { ...open, ok: false, remaining: 0, unavailable: true }
    }
    // Everywhere else a transient Redis outage must not take the product down
    // for every user, so the request is allowed and the incident is logged.
    return open
  }
}

export function checkRateLimit(identifier: string): Promise<RateLimitResult> {
  return check(API_LIMIT, identifier)
}

export function checkAuthRateLimit(
  identifier: string,
): Promise<RateLimitResult> {
  return check(AUTH_LIMIT, identifier)
}

export function checkSessionRateLimit(
  identifier: string,
): Promise<RateLimitResult> {
  return check(SESSION_LIMIT, identifier)
}

export function checkGenerateRateLimit(
  identifier: string,
): Promise<RateLimitResult> {
  return check(GENERATE_LIMIT, identifier)
}

export function checkWhatsappRateLimit(
  identifier: string,
): Promise<RateLimitResult> {
  return check(WHATSAPP_LIMIT, identifier)
}

export function checkGuestSessionRateLimit(
  identifier: string,
): Promise<RateLimitResult> {
  return check(GUEST_LIMIT, identifier)
}

export function checkAssistantRateLimit(
  identifier: string,
): Promise<RateLimitResult> {
  return check(ASSISTANT_LIMIT, identifier)
}

export function checkPublicRateLimit(
  identifier: string,
): Promise<RateLimitResult> {
  return check(PUBLIC_LIMIT, identifier)
}

export function checkBookingSlotsRateLimit(
  identifier: string,
): Promise<RateLimitResult> {
  return check(BOOKING_SLOTS_LIMIT, identifier)
}

export function checkBookingRequestRateLimit(
  identifier: string,
): Promise<RateLimitResult> {
  return check(BOOKING_REQUEST_LIMIT, identifier)
}

export function checkCheckoutRateLimit(
  identifier: string,
): Promise<RateLimitResult> {
  return check(CHECKOUT_LIMIT, identifier)
}

export function checkPairingRateLimit(
  identifier: string,
): Promise<RateLimitResult> {
  return check(PAIRING_LIMIT, identifier)
}

export function clientIp(request: Request): string {
  // Prefer x-real-ip: on Vercel it is set by the platform proxy and cannot be
  // spoofed by the client, whereas the leftmost x-forwarded-for entry is
  // attacker-controlled and would let a single caller evade the per-IP bucket.
  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) {
    return realIp
  }
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) {
      return first
    }
  }
  return 'unknown'
}

export function rateLimitHeaders(result: RateLimitResult): HeadersInit {
  return {
    'x-ratelimit-limit': String(result.limit),
    'x-ratelimit-remaining': String(Math.max(0, result.remaining)),
    'x-ratelimit-reset': String(result.reset),
  }
}
