import { getContainer } from '@/server/container'
import { ok, okPage, readJson } from '@/server/api/respond'
import { parseListTypeFilter, parsePageParams } from '@/server/api/pagination'
import { route } from '@/server/api/route'

export function POST(request: Request) {
  return route(request, { auth: 'lists:write' }, async userId => {
    const body = await readJson(request)
    const list = await getContainer().createList(userId, body)
    return ok(list, 201)
  })
}

export function GET(request: Request) {
  return route(request, { auth: 'lists:read' }, async userId => {
    const page = await getContainer().listUserLists(userId, {
      ...parsePageParams(request),
      type: parseListTypeFilter(request),
    })
    return okPage(page)
  })
}
