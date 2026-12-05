import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function GET(request: Request) {
  return route(request, { auth: 'tasks:read' }, async userId => {
    const date = new URL(request.url).searchParams.get('date') ?? ''
    const board = await getContainer().getDailyBoard(userId, date)
    return ok(board)
  })
}
