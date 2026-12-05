import { NextResponse } from 'next/server'
import { fail, ok } from '@/server/api/respond'
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  getUserIdFromRequest,
  readSessionToken,
  sessionCookieOptions,
} from '@/server/session/session'
import {
  claimWebHandoffCode,
  issueWebHandoffCode,
  webHandoffDestination,
  webHandoffUrl,
} from '@/server/session/web-handoff'
import { route } from '@/server/api/route'
import { withRequestId } from '@/server/api/request-context'

// The signed-in app asks for a URL that opens a web page as the same account.
export function POST(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const body = (await request.json().catch(() => ({}))) as { next?: unknown }
    const destination = webHandoffDestination(body.next)
    if (!destination) {
      return fail('VALIDATION_ERROR', 'Unsupported destination.', 422)
    }
    const code = await issueWebHandoffCode(userId, new Date())
    if (!code) {
      return fail(
        'SERVICE_UNAVAILABLE',
        'Handoff is unavailable right now.',
        503,
      )
    }
    const origin = new URL(request.url).origin
    return ok({ url: webHandoffUrl(origin, code, destination) })
  })
}

// The system browser lands here, trades the code for a session cookie and goes
// on to the page. A spent or forged code falls back to sign-in for that page.
async function handleGet(request: Request) {
  const url = new URL(request.url)
  const destination = webHandoffDestination(url.searchParams.get('next')) ?? '/'
  const code = url.searchParams.get('code') ?? ''
  const token = code ? await claimWebHandoffCode(code) : null
  const userId = token ? await readSessionToken(token) : null
  if (!token || !userId) {
    const signIn = new URL('/', request.url)
    signIn.searchParams.set('returnTo', destination)
    return NextResponse.redirect(signIn, 303)
  }
  const response = NextResponse.redirect(new URL(destination, request.url), 303)
  // A link made by one account and opened in a browser signed in as another
  // must not swap the session under that person: the code is spent, they go on
  // as themselves.
  const current = await getUserIdFromRequest(request)
  if (current && current !== userId) {
    return response
  }
  response.cookies.set(
    SESSION_COOKIE,
    token,
    sessionCookieOptions(SESSION_TTL_SECONDS),
  )
  return response
}

export const GET = withRequestId(handleGet)
