import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'session' }, async userId => {
    const { id } = await params
    await getContainer().revokeApiKey(userId, id)
    return ok({ revoked: true })
  })
}
