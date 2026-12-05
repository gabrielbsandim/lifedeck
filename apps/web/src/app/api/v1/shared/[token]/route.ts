import { getContainer } from '@/server/container'
import { handleError, ok } from '@/server/api/respond'
import { enforcePublicRateLimit } from '@/server/api/public-guard'
import { withRequestId } from '@/server/api/request-context'

async function handleGet(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const limited = await enforcePublicRateLimit(request, 'shared')
    if (limited) {
      return limited
    }
    const { token } = await params
    const board = await getContainer().getSharedBoard(token)
    return ok(board)
  } catch (error) {
    return handleError(error)
  }
}

export const GET = withRequestId(handleGet)
