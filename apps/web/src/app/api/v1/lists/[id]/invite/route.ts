import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { resolveLocaleFromHeader } from '@/lib/i18n/get-locale'
import { route } from '@/server/api/route'
import { appConfig } from '@/server/config'

export function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'lists:write' }, async userId => {
    const { id } = await params
    const body = await request.json().catch(() => ({}))
    const appUrl = appConfig().appUrl ?? new URL(request.url).origin
    const locale = resolveLocaleFromHeader(
      request.headers.get('accept-language'),
    )
    const link = await getContainer().inviteToList(
      userId,
      id,
      body,
      appUrl,
      locale,
    )
    return ok(link, 201)
  })
}
