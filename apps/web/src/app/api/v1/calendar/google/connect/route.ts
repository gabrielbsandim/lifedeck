import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { getContainer } from '@/server/container'
import {
  requireEntitlement,
  requireFeature,
} from '@/server/api/entitlement-guard'
import { getUserIdFromRequest } from '@/server/session/session'
import { oauthStateCookieOptions } from '@/server/session/oauth-state'
import { CALENDAR_OAUTH_STATE_COOKIE } from '@/server/calendar/oauth-cookie'
import { withRequestId } from '@/server/api/request-context'

async function handleGet(request: Request) {
  const gate = requireFeature('calendar')
  if (gate) {
    return gate
  }
  const userId = await getUserIdFromRequest(request)
  if (!userId) {
    return NextResponse.redirect(new URL('/?auth=required', request.url))
  }
  if (await requireEntitlement(userId, 'calendarSync')) {
    return NextResponse.redirect(
      new URL('/calendar?calendar=error', request.url),
    )
  }

  const state = randomUUID()
  const url = getContainer().googleCalendarAuthUrl(state)
  const response = NextResponse.redirect(url)
  response.cookies.set(
    CALENDAR_OAUTH_STATE_COOKIE,
    state,
    oauthStateCookieOptions(600),
  )
  return response
}

export const GET = withRequestId(handleGet)
