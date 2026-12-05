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
    const userId = await optionalUserId(request, 'lists:read')
    const list = await getContainer().getList(id, userId)
    return ok(list)
  } catch (error) {
    return handleError(error)
  }
}

export function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'lists:write' }, async userId => {
    const { id } = await params
    const body = await readJson(request)
    const list = await getContainer().renameList(userId, id, body)
    return ok(list)
  })
}

export function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'lists:write' }, async userId => {
    const { id } = await params
    await getContainer().deleteList(userId, id)
    return ok({ deleted: true })
  })
}

export const GET = withRequestId(handleGet)
