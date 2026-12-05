import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'session' }, async userId => {
    const { id } = await params
    const members = await getContainer().listMembers(userId, id)
    return ok(members)
  })
}
