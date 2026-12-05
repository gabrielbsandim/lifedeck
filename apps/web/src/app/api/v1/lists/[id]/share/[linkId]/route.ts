import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; linkId: string }> },
) {
  return route(request, { auth: 'lists:write' }, async userId => {
    const { linkId } = await params
    await getContainer().revokeShareLink(userId, linkId)
    return ok({ revoked: true })
  })
}
