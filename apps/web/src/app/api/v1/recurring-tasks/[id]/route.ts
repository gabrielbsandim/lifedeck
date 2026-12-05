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
    const definition = await getContainer().updateRecurringTask(
      userId,
      id,
      body,
    )
    return ok(definition)
  })
}

export function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'tasks:write' }, async userId => {
    const { id } = await params
    await getContainer().deleteRecurringTask(userId, id)
    return ok({ deleted: true })
  })
}
