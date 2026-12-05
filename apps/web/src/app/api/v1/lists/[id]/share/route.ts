import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'lists:write' }, async userId => {
    const { id } = await params
    const body = await request.json().catch(() => ({}))
    const link = await getContainer().createShareLink(userId, id, body)
    return ok(link, 201)
  })
}

export function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'lists:read' }, async userId => {
    const { id } = await params
    const links = await getContainer().listShareLinks(userId, id)
    return ok(links)
  })
}
