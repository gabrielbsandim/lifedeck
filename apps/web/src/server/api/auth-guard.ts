import { type NextResponse } from 'next/server'
import { fail } from '@/server/api/respond'
import {
  checkAuthRateLimit,
  clientIp,
  rateLimitHeaders,
  type RateLimitResult,
} from '@/server/api/rate-limit'

async function enforceKey(key: string): Promise<NextResponse | null> {
  const result = await checkAuthRateLimit(key)
  if (result.ok) {
    return null
  }
  if (result.unavailable) {
    return fail(
      'SERVICE_UNAVAILABLE',
      'This is temporarily unavailable. Please try again in a moment.',
      503,
    )
  }
  return tooManyRequests(result)
}

export function tooManyRequests(result: RateLimitResult): NextResponse {
  return fail(
    'RATE_LIMITED',
    'Too many attempts. Please try again later.',
    429,
    undefined,
    { headers: rateLimitHeaders(result) },
  )
}

export function enforceAuthRateLimit(
  request: Request,
  scope: string,
  identity: string,
): Promise<NextResponse | null> {
  return enforceKey(`${scope}:${identity}:${clientIp(request)}`)
}

// Counts the identity across every IP, so a botnet cannot multiply the budget.
export function enforceIdentityRateLimit(
  scope: string,
  identity: string,
): Promise<NextResponse | null> {
  return enforceKey(`${scope}:${identity}`)
}
