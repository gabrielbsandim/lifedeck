import { getContainer } from '@/server/container'
import { fail, handleError, ok } from '@/server/api/respond'
import { isAuthorizedCron } from '@/server/api/cron-guard'
import { warmDb } from '@/server/db/warm-db'
import { withRequestId } from '@/server/api/request-context'

// Fanning out a large batch of due jobs must not be cut off mid-run.
export const POST = withRequestId(handlePost)
export const maxDuration = 300

async function handlePost(request: Request) {
  try {
    if (!isAuthorizedCron(request)) {
      return fail('UNAUTHORIZED', 'Invalid cron credentials.', 401)
    }
    // Resume a scaled-to-zero Neon compute before fanning out, so the first
    // query does not fail on the cold start.
    await warmDb()
    const result = await getContainer().runScheduledFanOut()
    return ok(result)
  } catch (error) {
    return handleError(error)
  }
}

// Vercel Cron invokes endpoints with GET; reuse the same guarded handler.
export const GET = POST
