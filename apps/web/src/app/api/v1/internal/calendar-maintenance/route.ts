import { getContainer } from '@/server/container'
import { fail, handleError, ok } from '@/server/api/respond'
import { isAuthorizedCron } from '@/server/api/cron-guard'
import { warmDb } from '@/server/db/warm-db'
import { withRequestId } from '@/server/api/request-context'

// Reconciling every connection can fan out to several provider round-trips.
export const POST = withRequestId(handlePost)
export const maxDuration = 300

async function handlePost(request: Request) {
  try {
    if (!isAuthorizedCron(request)) {
      return fail('UNAUTHORIZED', 'Invalid cron credentials.', 401)
    }
    // Resume a scaled-to-zero Neon compute before reconciling, so the first
    // query does not fail on the cold start.
    await warmDb()
    const container = getContainer()
    const result = await container.runCalendarMaintenance()
    // Rides this job because it is the least frequent one, not because it is
    // about calendars.
    const { purged } = await container.purgeAuditEvents()
    return ok({ ...result, auditEventsPurged: purged })
  } catch (error) {
    return handleError(error)
  }
}

// Vercel Cron invokes endpoints with GET; reuse the same guarded handler.
export const GET = POST
