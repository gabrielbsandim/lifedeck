import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

// Mark (or, with { done: false }, un-mark) a habit as done for a civil date,
// defaulting to today. Returns the habit's refreshed streak view.
export function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(request, { auth: 'tasks:write' }, async userId => {
    const { id } = await params
    const body = await request.json().catch(() => ({}))
    const habit = await getContainer().logHabit(userId, id, body)
    return ok(habit)
  })
}
