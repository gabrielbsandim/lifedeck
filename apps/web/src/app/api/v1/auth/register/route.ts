import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { enforceAuthRateLimit } from '@/server/api/auth-guard'
import { route } from '@/server/api/route'
import { resolveLocaleFromHeader } from '@/lib/i18n/get-locale'

export function POST(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const limited = await enforceAuthRateLimit(request, 'register', userId)
    if (limited) {
      return limited
    }
    const body = await readJson(request)
    const locale = resolveLocaleFromHeader(
      request.headers.get('accept-language'),
    )
    return ok(await getContainer().registerWithEmail(userId, body, locale))
  })
}
