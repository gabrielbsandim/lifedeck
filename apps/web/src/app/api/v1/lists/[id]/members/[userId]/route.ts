import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; userId: string }> },
) {
  return route(request, { auth: 'session' }, async requesterId => {
    const { id, userId } = await params
    await getContainer().removeMember(requesterId, id, userId)
    return ok({ removed: true })
  })
}
