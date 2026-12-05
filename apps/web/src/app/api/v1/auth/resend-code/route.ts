import { NextResponse } from 'next/server'
import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { enforceAuthRateLimit } from '@/server/api/auth-guard'
import { resolveLocaleFromHeader } from '@/lib/i18n/get-locale'
import { route } from '@/server/api/route'

export function POST(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const limited = await enforceAuthRateLimit(request, 'resend-code', userId)
    if (limited instanceof NextResponse) {
      return limited
    }
    const locale = resolveLocaleFromHeader(
      request.headers.get('accept-language'),
    )
    const user = await getContainer().requestEmailVerification(userId, locale)
    return ok(user)
  })
}
