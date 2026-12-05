import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  return route(request, { auth: 'lists:write' }, async userId => {
    const { token } = await params
    const member = await getContainer().joinListByToken(userId, token)
    return ok(member, 201)
  })
}
