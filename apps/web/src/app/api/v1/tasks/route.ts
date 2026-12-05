import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function POST(request: Request) {
  return route(request, { auth: 'tasks:write' }, async userId => {
    const body = await readJson(request)
    const task = await getContainer().createTask(userId, body)
    return ok(task, 201)
  })
}
