import { getContainer } from '@/server/container'
import { ok, okPage, readJson } from '@/server/api/respond'
import { parsePageParams } from '@/server/api/pagination'
import { route } from '@/server/api/route'

export function POST(request: Request) {
  return route(request, { auth: 'tasks:write' }, async userId => {
    const body = await readJson(request)
    const definition = await getContainer().createRecurringTask(userId, body)
    return ok(definition, 201)
  })
}

export function GET(request: Request) {
  return route(request, { auth: 'tasks:read' }, async userId => {
    const page = await getContainer().listRecurringTasks(
      userId,
      parsePageParams(request),
    )
    return okPage(page)
  })
}
