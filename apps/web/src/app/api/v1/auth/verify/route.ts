import { NextResponse } from 'next/server'
import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { enforceAuthRateLimit } from '@/server/api/auth-guard'
import { route } from '@/server/api/route'

export function POST(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const limited = await enforceAuthRateLimit(request, 'verify', userId)
    if (limited instanceof NextResponse) {
      return limited
    }
    const body = await readJson(request)
    const user = await getContainer().verifyEmail(userId, body)
    return ok(user)
  })
}
