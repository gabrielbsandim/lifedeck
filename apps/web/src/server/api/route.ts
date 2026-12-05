import { NextResponse } from 'next/server'
import type { ApiScope, Entitlement } from '@lifedeck/domain'
import { requireScope } from '@/server/api/authenticate'
import {
  requireEntitlement,
  requireFeature,
} from '@/server/api/entitlement-guard'
import type { Feature } from '@/server/api/features'
import { runWithRequestId } from '@/server/api/request-context'
import { fail, handleError } from '@/server/api/respond'
import { getUserIdFromRequest } from '@/server/session/session'
import { ForbiddenError } from '@lifedeck/application'
import { recordRefusal } from '@/server/api/audit-trail'

export type RouteGuard = {
  // Off answers 404 before anything about the caller is read.
  feature?: Feature
  // A scope accepts an API key or a session. 'session' is for what a key must
  // never reach, such as managing the keys themselves.
  auth: ApiScope | 'session'
  entitlement?: Entitlement
}

type Run = (userId: string) => Promise<Response>

// The order every authenticated route follows: feature flag, who is calling,
// what their plan includes, then the handler, with any error mapped once.
export function route(
  request: Request,
  guard: RouteGuard,
  run: Run,
): Promise<Response> {
  return runWithRequestId(request, () => guarded(request, guard, run))
}

async function guarded(
  request: Request,
  guard: RouteGuard,
  run: Run,
): Promise<Response> {
  try {
    const gate = guard.feature ? requireFeature(guard.feature) : null
    if (gate) {
      return gate
    }
    const caller = await authenticate(request, guard.auth)
    if (caller instanceof NextResponse) {
      return caller
    }
    const denied = guard.entitlement
      ? await requireEntitlement(caller.userId, guard.entitlement)
      : null
    if (denied) {
      return denied
    }
    return await refusalAudited(request, caller.userId, run)
  } catch (error) {
    return handleError(error)
  }
}

async function refusalAudited(
  request: Request,
  userId: string,
  run: Run,
): Promise<Response> {
  try {
    return await run(userId)
  } catch (error) {
    if (error instanceof ForbiddenError) {
      await recordRefusal('access.denied', request, userId)
    }
    throw error
  }
}

async function authenticate(
  request: Request,
  auth: RouteGuard['auth'],
): Promise<{ userId: string } | NextResponse> {
  if (auth !== 'session') {
    return requireScope(request, auth)
  }
  const userId = await getUserIdFromRequest(request)
  if (!userId) {
    return fail('UNAUTHORIZED', 'Authentication required.', 401)
  }
  return { userId }
}
