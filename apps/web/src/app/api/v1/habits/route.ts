import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function POST(request: Request) {
  return route(request, { auth: 'tasks:write' }, async userId => {
    const body = await readJson(request)
    const habit = await getContainer().createHabit(userId, body)
    return ok(habit, 201)
  })
}

export function GET(request: Request) {
  return route(request, { auth: 'tasks:read' }, async userId => {
    const habits = await getContainer().listHabits(userId)
    return ok(habits)
  })
}
