import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'tasks:read' }, async userId => {
    const { id } = await params
    const subtasks = await getContainer().listSubtasks(userId, id)
    return ok(subtasks)
  })
}

export function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'tasks:write' }, async userId => {
    const { id } = await params
    const body = await readJson(request)
    const subtask = await getContainer().createSubtask(userId, id, body)
    return ok(subtask, 201)
  })
}

export function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'tasks:write' }, async userId => {
    const { id } = await params
    const body = await readJson(request)
    const subtasks = await getContainer().reorderSubtasks(userId, id, body)
    return ok(subtasks)
  })
}
