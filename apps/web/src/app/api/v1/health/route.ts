import { getContainer } from '@/server/container'
import { handleError, ok } from '@/server/api/respond'
import { withRequestId } from '@/server/api/request-context'

export const dynamic = 'force-dynamic'

async function handleGet() {
  try {
    const report = await getContainer().checkHealth()
    return ok(report, report.status === 'down' ? 503 : 200)
  } catch (error) {
    return handleError(error)
  }
}

export const GET = withRequestId(handleGet)
