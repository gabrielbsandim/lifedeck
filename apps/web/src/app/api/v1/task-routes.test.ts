// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NotFoundError } from '@lifedeck/application'

const container = {
  authenticateApiKey: vi.fn(),
  getAnalytics: vi.fn(),
  getDailyBoard: vi.fn(),
  createHabit: vi.fn(),
  listHabits: vi.fn(),
  updateHabit: vi.fn(),
  deleteHabit: vi.fn(),
  logHabit: vi.fn(),
  createRecurringTask: vi.fn(),
  listRecurringTasks: vi.fn(),
  updateRecurringTask: vi.fn(),
  deleteRecurringTask: vi.fn(),
  updateSubtask: vi.fn(),
  deleteSubtask: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  deleteTask: vi.fn(),
  bringTaskToToday: vi.fn(),
  listSubtasks: vi.fn(),
  createSubtask: vi.fn(),
  reorderSubtasks: vi.fn(),
}
const getUserIdFromRequest = vi.fn()

vi.mock('@/server/container', () => ({ getContainer: () => container }))
vi.mock('@/server/session/session', () => ({
  getUserIdFromRequest: (request: Request) => getUserIdFromRequest(request),
}))
vi.mock('@/server/api/logger', () => ({ log: vi.fn() }))

const analytics = await import('@/app/api/v1/analytics/route')
const daily = await import('@/app/api/v1/daily/route')
const habits = await import('@/app/api/v1/habits/route')
const habit = await import('@/app/api/v1/habits/[id]/route')
const habitLogs = await import('@/app/api/v1/habits/[id]/logs/route')
const recurring = await import('@/app/api/v1/recurring-tasks/route')
const recurringTask = await import('@/app/api/v1/recurring-tasks/[id]/route')
const subtask = await import('@/app/api/v1/subtasks/[id]/route')
const tasks = await import('@/app/api/v1/tasks/route')
const task = await import('@/app/api/v1/tasks/[id]/route')
const carryForward = await import('@/app/api/v1/tasks/[id]/carry-forward/route')
const taskSubtasks = await import('@/app/api/v1/tasks/[id]/subtasks/route')

const ORIGIN = 'https://lifedeck.test/api/v1'
const BODY = { title: 'x' }
const PAGE = { items: [{ id: 'r-1' }], nextCursor: null }
const withId = { params: Promise.resolve({ id: 'id-1' }) }

type Handler = (request: Request, context: typeof withId) => Promise<Response>

type Case = {
  name: string
  handler: Handler
  method: string
  path: string
  body?: unknown
  calls: keyof typeof container
  with: unknown[]
  status: number
  // Absent for the one route an API key must not reach.
  scope?: string
}

const cases: Case[] = [
  {
    name: 'analytics',
    handler: analytics.GET,
    method: 'GET',
    path: '/analytics?days=7',
    calls: 'getAnalytics',
    with: ['user-1', { days: 7 }],
    status: 200,
    scope: 'analytics:read',
  },
  {
    name: 'daily board',
    handler: daily.GET,
    method: 'GET',
    path: '/daily?date=2026-12-05',
    calls: 'getDailyBoard',
    with: ['user-1', '2026-12-05'],
    status: 200,
    scope: 'tasks:read',
  },
  {
    name: 'create habit',
    handler: habits.POST,
    method: 'POST',
    path: '/habits',
    body: BODY,
    calls: 'createHabit',
    with: ['user-1', BODY],
    status: 201,
    scope: 'tasks:write',
  },
  {
    name: 'list habits',
    handler: habits.GET,
    method: 'GET',
    path: '/habits',
    calls: 'listHabits',
    with: ['user-1'],
    status: 200,
    scope: 'tasks:read',
  },
  {
    name: 'update habit',
    handler: habit.PATCH,
    method: 'PATCH',
    path: '/habits/id-1',
    body: BODY,
    calls: 'updateHabit',
    with: ['user-1', 'id-1', BODY],
    status: 200,
    scope: 'tasks:write',
  },
  {
    name: 'delete habit',
    handler: habit.DELETE,
    method: 'DELETE',
    path: '/habits/id-1',
    calls: 'deleteHabit',
    with: ['user-1', 'id-1'],
    status: 200,
    scope: 'tasks:write',
  },
  {
    name: 'log habit',
    handler: habitLogs.POST,
    method: 'POST',
    path: '/habits/id-1/logs',
    body: { done: false },
    calls: 'logHabit',
    with: ['user-1', 'id-1', { done: false }],
    status: 200,
    scope: 'tasks:write',
  },
  {
    name: 'create recurring task',
    handler: recurring.POST,
    method: 'POST',
    path: '/recurring-tasks',
    body: BODY,
    calls: 'createRecurringTask',
    with: ['user-1', BODY],
    status: 201,
    scope: 'tasks:write',
  },
  {
    name: 'list recurring tasks',
    handler: recurring.GET,
    method: 'GET',
    path: '/recurring-tasks?limit=10',
    calls: 'listRecurringTasks',
    with: ['user-1', { limit: 10, cursor: null }],
    status: 200,
    scope: 'tasks:read',
  },
  {
    name: 'update recurring task',
    handler: recurringTask.PATCH,
    method: 'PATCH',
    path: '/recurring-tasks/id-1',
    body: BODY,
    calls: 'updateRecurringTask',
    with: ['user-1', 'id-1', BODY],
    status: 200,
    scope: 'tasks:write',
  },
  {
    name: 'delete recurring task',
    handler: recurringTask.DELETE,
    method: 'DELETE',
    path: '/recurring-tasks/id-1',
    calls: 'deleteRecurringTask',
    with: ['user-1', 'id-1'],
    status: 200,
    scope: 'tasks:write',
  },
  {
    name: 'update subtask',
    handler: subtask.PATCH,
    method: 'PATCH',
    path: '/subtasks/id-1',
    body: BODY,
    calls: 'updateSubtask',
    with: ['user-1', 'id-1', BODY],
    status: 200,
    scope: 'tasks:write',
  },
  {
    name: 'delete subtask',
    handler: subtask.DELETE,
    method: 'DELETE',
    path: '/subtasks/id-1',
    calls: 'deleteSubtask',
    with: ['user-1', 'id-1'],
    status: 200,
    scope: 'tasks:write',
  },
  {
    name: 'create task',
    handler: tasks.POST,
    method: 'POST',
    path: '/tasks',
    body: BODY,
    calls: 'createTask',
    with: ['user-1', BODY],
    status: 201,
    scope: 'tasks:write',
  },
  {
    name: 'update task',
    handler: task.PATCH,
    method: 'PATCH',
    path: '/tasks/id-1',
    body: BODY,
    calls: 'updateTask',
    with: ['user-1', 'id-1', BODY],
    status: 200,
    scope: 'tasks:write',
  },
  {
    name: 'delete task',
    handler: task.DELETE,
    method: 'DELETE',
    path: '/tasks/id-1',
    calls: 'deleteTask',
    with: ['user-1', 'id-1'],
    status: 200,
    scope: 'tasks:write',
  },
  {
    name: 'carry task forward',
    handler: carryForward.POST,
    method: 'POST',
    path: '/tasks/id-1/carry-forward',
    calls: 'bringTaskToToday',
    with: ['user-1', 'id-1'],
    status: 201,
  },
  {
    name: 'list subtasks',
    handler: taskSubtasks.GET,
    method: 'GET',
    path: '/tasks/id-1/subtasks',
    calls: 'listSubtasks',
    with: ['user-1', 'id-1'],
    status: 200,
    scope: 'tasks:read',
  },
  {
    name: 'create subtask',
    handler: taskSubtasks.POST,
    method: 'POST',
    path: '/tasks/id-1/subtasks',
    body: BODY,
    calls: 'createSubtask',
    with: ['user-1', 'id-1', BODY],
    status: 201,
    scope: 'tasks:write',
  },
  {
    name: 'reorder subtasks',
    handler: taskSubtasks.PATCH,
    method: 'PATCH',
    path: '/tasks/id-1/subtasks',
    body: BODY,
    calls: 'reorderSubtasks',
    with: ['user-1', 'id-1', BODY],
    status: 200,
    scope: 'tasks:write',
  },
]

function send(
  { method, path, body }: Case,
  headers: Record<string, string> = {},
): Request {
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const scoped = cases.filter(each => each.scope)
const withBody = scoped.filter(each => each.body && each.name !== 'log habit')

describe('task, habit and analytics routes', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    getUserIdFromRequest.mockResolvedValue('user-1')
    container.listRecurringTasks.mockResolvedValue(PAGE)
  })

  it.each(cases)('$name runs for the signed-in user', async each => {
    const response = await each.handler(send(each), withId)

    expect(response.status).toBe(each.status)
    expect(container[each.calls]).toHaveBeenCalledWith(...each.with)
  })

  it.each(cases)('$name answers 401 to an anonymous caller', async each => {
    getUserIdFromRequest.mockResolvedValue(null)

    const response = await each.handler(send(each), withId)

    expect(response.status).toBe(401)
    expect(container[each.calls]).not.toHaveBeenCalled()
  })

  it.each(scoped)('$name accepts a key holding $scope', async each => {
    container.authenticateApiKey.mockResolvedValue({
      keyId: 'key-1',
      userId: 'user-2',
      scopes: [each.scope],
    })

    const response = await each.handler(
      send(each, { authorization: 'Bearer tk_live_abc' }),
      withId,
    )

    expect(response.status).toBe(each.status)
    expect(container[each.calls]).toHaveBeenCalledWith(
      'user-2',
      ...each.with.slice(1),
    )
  })

  it.each(scoped)('$name answers 403 to a key without $scope', async each => {
    container.authenticateApiKey.mockResolvedValue({
      keyId: 'key-1',
      userId: 'user-2',
      scopes: [],
    })

    const response = await each.handler(
      send(each, { authorization: 'Bearer tk_live_abc' }),
      withId,
    )

    expect(response.status).toBe(403)
    expect(container[each.calls]).not.toHaveBeenCalled()
  })

  it('does not let an API key carry a task forward', async () => {
    getUserIdFromRequest.mockResolvedValue(null)
    container.authenticateApiKey.mockResolvedValue({
      keyId: 'key-1',
      userId: 'user-2',
      scopes: ['tasks:write'],
    })

    const response = await carryForward.POST(
      new Request(`${ORIGIN}/tasks/id-1/carry-forward`, {
        method: 'POST',
        headers: { authorization: 'Bearer tk_live_abc' },
      }),
      withId,
    )

    expect(response.status).toBe(401)
    expect(container.bringTaskToToday).not.toHaveBeenCalled()
  })

  it.each(cases)('$name maps a use case failure', async each => {
    container[each.calls].mockRejectedValue(new NotFoundError('Missing.'))

    const response = await each.handler(send(each), withId)

    expect(response.status).toBe(404)
  })

  it.each(withBody)(
    '$name answers 400 to a body that is not JSON',
    async each => {
      const response = await each.handler(
        new Request(`${ORIGIN}${each.path}`, {
          method: each.method,
          body: '{not json',
        }),
        withId,
      )

      expect(response.status).toBe(400)
      expect(container[each.calls]).not.toHaveBeenCalled()
    },
  )

  it('logs a habit for today when the body is missing', async () => {
    const response = await habitLogs.POST(
      new Request(`${ORIGIN}/habits/id-1/logs`, { method: 'POST' }),
      withId,
    )

    expect(response.status).toBe(200)
    expect(container.logHabit).toHaveBeenCalledWith('user-1', 'id-1', {})
  })

  it('leaves the analytics window to the use case without a valid days', async () => {
    await analytics.GET(new Request(`${ORIGIN}/analytics?days=abc`))

    expect(container.getAnalytics).toHaveBeenCalledWith('user-1', {
      days: undefined,
    })
  })

  it('returns a page of recurring tasks with its cursor', async () => {
    const response = await recurring.GET(
      new Request(`${ORIGIN}/recurring-tasks`),
    )

    await expect(response.json()).resolves.toEqual({
      data: PAGE.items,
      nextCursor: null,
    })
  })
})
