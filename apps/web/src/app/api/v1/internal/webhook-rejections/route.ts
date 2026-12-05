import { fail, handleError, ok } from '@/server/api/respond'
import { isAuthorizedCron } from '@/server/api/cron-guard'
import { withRequestId } from '@/server/api/request-context'
import { readRejectedWebhooks } from '@/server/api/webhook-alert'

// Read by the operator, with the scheduler's secret: there is no admin role to
// hang a screen on, and the counts name no person.
async function handleGet(request: Request) {
  try {
    if (!isAuthorizedCron(request)) {
      return fail('UNAUTHORIZED', 'Invalid cron credentials.', 401)
    }
    const days = await readRejectedWebhooks()
    return ok({ counted: days !== null, days: days ?? [] })
  } catch (error) {
    return handleError(error)
  }
}

export const GET = withRequestId(handleGet)
