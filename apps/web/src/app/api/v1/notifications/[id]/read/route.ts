import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'session' }, async userId => {
    const { id } = await params
    const result = await getContainer().markNotificationRead(userId, id)
    return ok(result)
  })
}
