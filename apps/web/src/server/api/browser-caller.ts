import { NextResponse } from 'next/server'
import type { Entitlement } from '@lifedeck/domain'
import { requireEntitlement } from '@/server/api/entitlement-guard'
import { getUserIdFromRequest } from '@/server/session/session'

// The OAuth redirects answer a browser, not an API client: a caller with no
// session or no plan is sent to a page instead of handed a JSON error.
export async function browserCaller(
  request: Request,
  entitlement: Entitlement,
  denied: () => NextResponse,
): Promise<string | NextResponse> {
  const userId = await getUserIdFromRequest(request)
  if (!userId) {
    return NextResponse.redirect(new URL('/?auth=required', request.url))
  }
  if (await requireEntitlement(userId, entitlement)) {
    return denied()
  }
  return userId
}
