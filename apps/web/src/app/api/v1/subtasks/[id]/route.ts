import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'tasks:write' }, async userId => {
    const { id } = await params
    const body = await readJson(request)
    const subtask = await getContainer().updateSubtask(userId, id, body)
    return ok(subtask)
  })
}

export function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'tasks:write' }, async userId => {
    const { id } = await params
    await getContainer().deleteSubtask(userId, id)
    return ok({ deleted: true })
  })
}
