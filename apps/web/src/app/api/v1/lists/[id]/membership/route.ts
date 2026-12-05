import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'session' }, async requesterId => {
    const { id } = await params
    await getContainer().leaveList(requesterId, id)
    return ok({ left: true })
  })
}
