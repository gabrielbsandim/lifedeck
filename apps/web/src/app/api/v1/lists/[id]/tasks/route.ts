import { getContainer } from '@/server/container'
import { handleError, ok, readJson } from '@/server/api/respond'
import { optionalUserId } from '@/server/api/authenticate'
import { route } from '@/server/api/route'
import { withRequestId } from '@/server/api/request-context'

async function handleGet(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const userId = await optionalUserId(request, 'tasks:read')
    const tasks = await getContainer().listListTasks(userId, id)
    return ok(tasks)
  } catch (error) {
    return handleError(error)
  }
}

export function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'tasks:write' }, async userId => {
    const { id } = await params
    const body = await readJson(request)
    const tasks = await getContainer().reorderTasks(userId, id, body)
    return ok(tasks)
  })
}

export const GET = withRequestId(handleGet)
