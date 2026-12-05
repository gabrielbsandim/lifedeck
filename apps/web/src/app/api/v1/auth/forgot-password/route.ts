import { after, NextResponse } from 'next/server'
import { requestPasswordResetSchema } from '@lifedeck/application'
import { getContainer } from '@/server/container'
import { handleError, ok } from '@/server/api/respond'
import {
  enforceAuthRateLimit,
  enforceIdentityRateLimit,
} from '@/server/api/auth-guard'
import { log } from '@/server/api/logger'
import { resolveLocaleFromHeader } from '@/lib/i18n/get-locale'
import { withRequestId } from '@/server/api/request-context'

// Answers the same whether or not the account exists. The lookup and the email
// run in after() so response time does not leak it either.
async function handlePost(request: Request) {
  try {
    const input = requestPasswordResetSchema.parse(
      await request.json().catch(() => ({})),
    )
    const email = input.email.toLowerCase()
    const limited =
      (await enforceAuthRateLimit(request, 'forgot-password', email)) ??
      (await enforceIdentityRateLimit('forgot-password', email))
    if (limited instanceof NextResponse) {
      return limited
    }
    const locale = resolveLocaleFromHeader(
      request.headers.get('accept-language'),
    )
    after(async () => {
      try {
        await getContainer().requestPasswordReset(input, locale)
      } catch (error) {
        log('error', 'Password reset request failed', {
          error: error instanceof Error ? error.message : String(error),
        })
      }
    })
    return ok({ sent: true })
  } catch (error) {
    return handleError(error)
  }
}

export const POST = withRequestId(handlePost)
