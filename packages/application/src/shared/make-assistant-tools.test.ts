import { describe, expect, it, vi } from 'vitest'
import { User, asEntityId } from '@lifedeck/domain'
import {
  makeAssistantTools,
  type AssistantToolsDeps,
} from '@/shared/make-assistant-tools'
import { ForbiddenError, NotFoundError } from '@/errors/use-case-error'

const USER_ID = '11111111-1111-4111-8111-111111111111'
const NOW = new Date('2026-07-19T12:00:00.000Z')

function user(overrides?: { timezone?: string; homeLocation?: string }) {
  const u = User.createGuest({
    id: asEntityId(USER_ID),
    displayName: 'Gabriel',
    locale: 'pt',
    timezone: overrides?.timezone ?? 'America/Sao_Paulo',
    createdAt: NOW,
  })
  if (overrides?.homeLocation) {
    u.updateProfile({ homeLocation: overrides.homeLocation })
  }
  return u
}

// A fully-faked deps bag; each test overrides only what it asserts on.
function build(overrides: Partial<AssistantToolsDeps> = {}) {
  const deps: AssistantToolsDeps = {
    users: { findById: async () => user() },
    clock: { now: () => NOW },
    weather: {
      getForecast: async () => ({ ok: false, reason: 'unavailable' }),
      resolveLocation: async () => ({ ok: false, reason: 'unavailable' }),
    },
    getDailyBoard: vi.fn(async () => ({
      list: { id: 'list-1' },
      tasks: [{ id: 'task-1', title: 'Buy milk', status: 'pending' }],
      carryOver: [],
    })) as unknown as AssistantToolsDeps['getDailyBoard'],
    listListTasks: vi.fn(
      async () => [],
    ) as unknown as AssistantToolsDeps['listListTasks'],
    listUserLists: vi.fn(async () => ({
      items: [
        { id: 'list-1', title: 'Today' },
        { id: 'list-9', title: 'Groceries' },
      ],
    })) as unknown as AssistantToolsDeps['listUserLists'],
    listCalendarEvents: vi.fn(
      async () => [],
    ) as unknown as AssistantToolsDeps['listCalendarEvents'],
    findFreeSlots: vi.fn(
      async () => [],
    ) as unknown as AssistantToolsDeps['findFreeSlots'],
    createTask: vi.fn(async () => ({
      id: 'task-1',
    })) as unknown as AssistantToolsDeps['createTask'],
    updateTask: vi.fn(
      async () => undefined,
    ) as unknown as AssistantToolsDeps['updateTask'],
    deleteTask: vi.fn(
      async () => undefined,
    ) as unknown as AssistantToolsDeps['deleteTask'],
    bringTaskToToday: vi.fn(
      async () => undefined,
    ) as unknown as AssistantToolsDeps['bringTaskToToday'],
    createList: vi.fn(async () => ({
      id: 'list-2',
    })) as unknown as AssistantToolsDeps['createList'],
    createSubtask: vi.fn(async () => ({
      id: 'sub-1',
    })) as unknown as AssistantToolsDeps['createSubtask'],
    updateSubtask: vi.fn(
      async () => undefined,
    ) as unknown as AssistantToolsDeps['updateSubtask'],
    createCalendarEvent: vi.fn(async () => ({
      id: 'event-1',
    })) as unknown as AssistantToolsDeps['createCalendarEvent'],
    updateCalendarEvent: vi.fn(
      async () => undefined,
    ) as unknown as AssistantToolsDeps['updateCalendarEvent'],
    updateCalendarOccurrence: vi.fn(
      async () => undefined,
    ) as unknown as AssistantToolsDeps['updateCalendarOccurrence'],
    deleteCalendarOccurrence: vi.fn(
      async () => undefined,
    ) as unknown as AssistantToolsDeps['deleteCalendarOccurrence'],
    deleteCalendarEvent: vi.fn(
      async () => undefined,
    ) as unknown as AssistantToolsDeps['deleteCalendarEvent'],
    setAssistantProfile: vi.fn(async () => ({
      assistantProfile: {
        homeLocation: null,
        workLocation: null,
        wakeHour: null,
        quietHoursStart: null,
        quietHoursEnd: null,
        workHoursStart: null,
        workHoursEnd: null,
        briefEnabled: false,
        briefHour: null,
        nudgesEnabled: true,
        people: [],
        notes: [],
      },
    })) as unknown as AssistantToolsDeps['setAssistantProfile'],
    createHabit: vi.fn(async () => ({
      id: 'habit-1',
    })) as unknown as AssistantToolsDeps['createHabit'],
    listHabits: vi.fn(async () => [
      {
        id: 'habit-1',
        title: 'Meditate',
        currentStreak: 3,
        doneToday: false,
        scheduledToday: true,
        active: true,
      },
    ]) as unknown as AssistantToolsDeps['listHabits'],
    logHabit: vi.fn(async () => ({
      currentStreak: 4,
      doneToday: true,
    })) as unknown as AssistantToolsDeps['logHabit'],
    booking: {
      shareBookingLink: vi.fn(async () => ({
        url: 'https://lifedeck.test/b/ana',
        active: true,
        services: [],
      })),
    } as unknown as AssistantToolsDeps['booking'],
    ...overrides,
  }
  return { tools: makeAssistantTools(deps), deps }
}

describe('makeAssistantTools', () => {
  it('grounds context in the user timezone, memory, and clock', async () => {
    const { tools } = build({
      users: {
        findById: async () => user({ homeLocation: 'Rio de Janeiro' }),
      },
    })

    const ctx = await tools.getContext(USER_ID)

    expect(ctx.timezone).toBe('America/Sao_Paulo')
    // Home is the weather default now; it rides along in the memory summary.
    expect(ctx.memory).toContain('Home: Rio de Janeiro')
    // Noon UTC is 09:00 in São Paulo (UTC-3).
    expect(ctx.nowIso).toBe('2026-07-19T09:00:00-03:00')
    expect(ctx.weekday).toBe('Sunday')
  })

  it('defaults a new task to today’s board list when no listId is given', async () => {
    const { tools, deps } = build()

    const result = await tools.addTask(USER_ID, { title: 'Call the vet' })

    expect(result).toEqual({
      id: 'task-1',
      title: 'Call the vet',
      added: true,
      alreadyExisted: false,
    })
    expect(deps.createTask).toHaveBeenCalledWith(USER_ID, {
      listId: 'list-1',
      title: 'Call the vet',
    })
  })

  it('reuses a task already on today’s board instead of duplicating it', async () => {
    const { tools, deps } = build()

    // Same task, typed with different case and punctuation.
    const result = await tools.addTask(USER_ID, { title: 'buy milk!' })

    expect(result).toEqual({
      id: 'task-1',
      title: 'Buy milk',
      added: false,
      alreadyExisted: true,
    })
    expect(deps.createTask).not.toHaveBeenCalled()
  })

  it('completes the existing task when a correction names it in other words', async () => {
    // August: told the walk was a task, the assistant added a second, pending one.
    const { tools, deps } = build({
      getDailyBoard: vi.fn(async () => ({
        list: { id: 'list-1' },
        tasks: [
          { id: 'task-walk', title: 'Passear com Rhaenyra', status: 'pending' },
        ],
        carryOver: [],
      })) as unknown as AssistantToolsDeps['getDailyBoard'],
    })

    const result = await tools.addTask(USER_ID, {
      title: 'passeamos com a Rhaenyra',
      completed: true,
    })

    expect(result).toEqual({
      id: 'task-walk',
      title: 'Passear com Rhaenyra',
      added: false,
      alreadyExisted: true,
    })
    expect(deps.createTask).not.toHaveBeenCalled()
    expect(deps.updateTask).toHaveBeenCalledWith(USER_ID, 'task-walk', {
      status: 'completed',
    })
  })

  it('brings a pending task from yesterday instead of adding a copy', async () => {
    const { tools, deps } = build({
      getDailyBoard: vi.fn(async () => ({
        list: { id: 'list-1' },
        tasks: [],
        carryOver: [
          {
            task: { id: 'old-1', title: 'Pagar a luz', status: 'pending' },
            fromDate: '2026-07-18',
          },
        ],
      })) as unknown as AssistantToolsDeps['getDailyBoard'],
      bringTaskToToday: vi.fn(async () => ({
        id: 'today-1',
      })) as unknown as AssistantToolsDeps['bringTaskToToday'],
    })

    const result = await tools.addTask(USER_ID, { title: 'pagar luz' })

    expect(deps.bringTaskToToday).toHaveBeenCalledWith(USER_ID, 'old-1')
    expect(result).toMatchObject({ id: 'today-1', alreadyExisted: true })
    expect(deps.createTask).not.toHaveBeenCalled()
  })

  it('adds a new errand when only a completed twin exists', async () => {
    const { tools, deps } = build({
      getDailyBoard: vi.fn(async () => ({
        list: { id: 'list-1' },
        tasks: [{ id: 'done-1', title: 'Buy milk', status: 'completed' }],
        carryOver: [],
      })) as unknown as AssistantToolsDeps['getDailyBoard'],
    })

    const result = await tools.addTask(USER_ID, { title: 'Buy milk' })

    expect(result.added).toBe(true)
    expect(deps.createTask).toHaveBeenCalled()
  })

  it('checks an explicit list for a duplicate', async () => {
    const { tools, deps } = build({
      listListTasks: vi.fn(async () => [
        { id: 'groc-1', title: 'Comprar pão', status: 'pending' },
      ]) as unknown as AssistantToolsDeps['listListTasks'],
    })

    const result = await tools.addTask(USER_ID, {
      title: 'comprar pao',
      listId: 'list-9',
    })

    expect(deps.listListTasks).toHaveBeenCalledWith(USER_ID, 'list-9')
    expect(result).toMatchObject({ id: 'groc-1', alreadyExisted: true })
    expect(deps.createTask).not.toHaveBeenCalled()
  })

  it('completes the task it adds when the user already did it', async () => {
    const { tools, deps } = build()

    await tools.addTask(USER_ID, { title: 'Call the vet', completed: true })

    expect(deps.updateTask).toHaveBeenCalledWith(USER_ID, 'task-1', {
      status: 'completed',
    })
  })

  it('completes an existing pending task rather than adding a second one', async () => {
    const { tools, deps } = build()

    const result = await tools.addTask(USER_ID, {
      title: 'Buy milk',
      completed: true,
    })

    expect(result.alreadyExisted).toBe(true)
    expect(deps.createTask).not.toHaveBeenCalled()
    expect(deps.updateTask).toHaveBeenCalledWith(USER_ID, 'task-1', {
      status: 'completed',
    })
  })

  describe('logActivity', () => {
    it('logs the habit whose name the user conjugated', async () => {
      // "Eu treinei ontem" has to reach the habit "Treinar".
      const { tools, deps } = build({
        listHabits: vi.fn(async () => [
          { id: 'habit-1', title: 'Treinar', active: true, currentStreak: 2 },
        ]) as unknown as AssistantToolsDeps['listHabits'],
        logHabit: vi.fn(async () => ({
          currentStreak: 3,
          doneToday: false,
        })) as unknown as AssistantToolsDeps['logHabit'],
      })

      const result = await tools.logActivity(USER_ID, {
        title: 'treinei',
        date: '2026-07-18',
      })

      expect(result).toEqual({
        kind: 'habit',
        id: 'habit-1',
        title: 'Treinar',
        date: '2026-07-18',
        currentStreak: 3,
      })
      expect(deps.logHabit).toHaveBeenCalledWith(USER_ID, 'habit-1', {
        date: '2026-07-18',
      })
      expect(deps.createTask).not.toHaveBeenCalled()
    })

    it('reaches a habit saved in another language through the other names', async () => {
      // "I went to the gym" has to reach the habit "Academia".
      const { tools, deps } = build({
        listHabits: vi.fn(async () => [
          { id: 'habit-1', title: 'Academia', active: true, currentStreak: 0 },
          { id: 'habit-2', title: 'Gym bag', active: true, currentStreak: 0 },
        ]) as unknown as AssistantToolsDeps['listHabits'],
        logHabit: vi.fn(async () => ({
          currentStreak: 1,
        })) as unknown as AssistantToolsDeps['logHabit'],
      })

      const translated = await tools.logActivity(USER_ID, {
        title: 'fui treinar',
        alsoKnownAs: ['academia', 'gimnasio'],
      })
      expect(translated).toMatchObject({ kind: 'habit', id: 'habit-1' })

      // The user's own words win over a translation.
      const own = await tools.logActivity(USER_ID, {
        title: 'packed the gym bag',
        alsoKnownAs: ['academia'],
      })
      expect(own).toMatchObject({ kind: 'habit', id: 'habit-2' })
      expect(deps.createTask).not.toHaveBeenCalled()
    })

    it('completes the matching task on the day’s board when no habit matches', async () => {
      // "Passeamos com a Rhaenyra" has to reach "Passear com Rhaenyra".
      const { tools, deps } = build({
        getDailyBoard: vi.fn(async () => ({
          list: { id: 'list-1' },
          tasks: [
            {
              id: 'task-9',
              title: 'Passear com Rhaenyra',
              status: 'pending',
            },
          ],
        })) as unknown as AssistantToolsDeps['getDailyBoard'],
      })

      const result = await tools.logActivity(USER_ID, {
        title: 'passeamos com a Rhaenyra',
      })

      expect(result).toEqual({
        kind: 'task',
        id: 'task-9',
        title: 'Passear com Rhaenyra',
        date: '2026-07-19',
      })
      expect(deps.updateTask).toHaveBeenCalledWith(USER_ID, 'task-9', {
        status: 'completed',
      })
      expect(deps.createTask).not.toHaveBeenCalled()
    })

    it('leaves an already completed task alone', async () => {
      const { tools, deps } = build({
        getDailyBoard: vi.fn(async () => ({
          list: { id: 'list-1' },
          tasks: [
            { id: 'task-9', title: 'Ir ao mercado', status: 'completed' },
          ],
        })) as unknown as AssistantToolsDeps['getDailyBoard'],
      })

      const result = await tools.logActivity(USER_ID, {
        title: 'fomos ao mercado',
      })

      expect(result.kind).toBe('task')
      expect(deps.updateTask).not.toHaveBeenCalled()
    })

    it('records an unmatched activity as an already-completed task', async () => {
      const { tools, deps } = build()

      const result = await tools.logActivity(USER_ID, {
        title: 'Consertei a bicicleta',
      })

      expect(result).toEqual({
        kind: 'created',
        id: 'task-1',
        title: 'Consertei a bicicleta',
        date: '2026-07-19',
      })
      expect(deps.createTask).toHaveBeenCalledWith(USER_ID, {
        listId: 'list-1',
        title: 'Consertei a bicicleta',
      })
      expect(deps.updateTask).toHaveBeenCalledWith(USER_ID, 'task-1', {
        status: 'completed',
      })
    })

    it('skips habits when the user said it was a task', async () => {
      const { tools, deps } = build({
        listHabits: vi.fn(async () => [
          { id: 'habit-1', title: 'Passear', active: true },
        ]) as unknown as AssistantToolsDeps['listHabits'],
        getDailyBoard: vi.fn(async () => ({
          list: { id: 'list-1' },
          tasks: [
            {
              id: 'task-walk',
              title: 'Passear com Rhaenyra',
              status: 'pending',
            },
          ],
          carryOver: [],
        })) as unknown as AssistantToolsDeps['getDailyBoard'],
      })

      const result = await tools.logActivity(USER_ID, {
        title: 'passeamos com a Rhaenyra',
        as: 'task',
      })

      expect(deps.listHabits).not.toHaveBeenCalled()
      expect(deps.logHabit).not.toHaveBeenCalled()
      expect(result).toMatchObject({ kind: 'task', id: 'task-walk' })
    })

    it('undoes each kind of logged activity', async () => {
      const { tools, deps } = build()
      const date = '2026-07-19'

      await tools.undoActivity(USER_ID, {
        kind: 'habit',
        id: 'habit-1',
        title: 'Passear',
        date,
      })
      await tools.undoActivity(USER_ID, {
        kind: 'task',
        id: 'task-1',
        title: 'Buy milk',
        date,
      })
      const result = await tools.undoActivity(USER_ID, {
        kind: 'created',
        id: 'task-2',
        title: 'Walk',
        date,
      })

      expect(result).toEqual({ ok: true })
      expect(deps.logHabit).toHaveBeenCalledWith(USER_ID, 'habit-1', {
        date,
        done: false,
      })
      expect(deps.updateTask).toHaveBeenCalledWith(USER_ID, 'task-1', {
        status: 'pending',
      })
      expect(deps.deleteTask).toHaveBeenCalledWith(USER_ID, 'task-2')
    })

    it('ignores an archived habit and falls through to tasks', async () => {
      const { tools, deps } = build({
        listHabits: vi.fn(async () => [
          { id: 'habit-1', title: 'Treinar', active: false, currentStreak: 0 },
        ]) as unknown as AssistantToolsDeps['listHabits'],
      })

      await tools.logActivity(USER_ID, { title: 'treinei' })

      expect(deps.logHabit).not.toHaveBeenCalled()
      expect(deps.createTask).toHaveBeenCalled()
    })
  })

  it('normalizes offset times to UTC and injects a default reminder', async () => {
    const { tools, deps } = build()

    await tools.addEvent(USER_ID, {
      title: 'Dentist',
      startsAt: '2026-07-20T11:30:00-03:00',
      endsAt: '2026-07-20T12:30:00-03:00',
    })

    expect(deps.createCalendarEvent).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        startsAt: '2026-07-20T14:30:00.000Z',
        endsAt: '2026-07-20T15:30:00.000Z',
        reminders: [30],
      }),
    )
  })

  it('keeps explicit reminders instead of the default', async () => {
    const { tools, deps } = build()

    await tools.addEvent(USER_ID, {
      title: 'Standup',
      startsAt: '2026-07-20T09:00:00-03:00',
      endsAt: '2026-07-20T09:15:00-03:00',
      reminders: [10, 60],
    })

    expect(deps.createCalendarEvent).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ reminders: [10, 60] }),
    )
  })

  it('completes a task by delegating to updateTask', async () => {
    const { tools, deps } = build()

    await tools.completeTask(USER_ID, 'task-9')

    expect(deps.updateTask).toHaveBeenCalledWith(USER_ID, 'task-9', {
      status: 'completed',
    })
  })

  it('summarizes the saved memory in the context', async () => {
    const remembered = user()
    remembered.updateProfile({ homeLocation: 'Lisbon' })
    remembered.rememberNote('prefers metric')
    const { tools } = build({ users: { findById: async () => remembered } })

    const ctx = await tools.getContext(USER_ID)

    expect(ctx.memory).toContain('Home: Lisbon')
    expect(ctx.memory).toContain('Note: prefers metric')
  })

  it('reports an empty memory when nothing is saved', async () => {
    const { tools } = build()
    const ctx = await tools.getContext(USER_ID)
    expect(ctx.memory).toBe('')
  })

  it('routes updateAssistantMemory through the use case and returns a summary', async () => {
    const setAssistantProfile = vi.fn(async () => ({
      assistantProfile: {
        homeLocation: 'Lisbon',
        workLocation: null,
        wakeHour: null,
        quietHoursStart: null,
        quietHoursEnd: null,
        workHoursStart: null,
        workHoursEnd: null,
        briefEnabled: false,
        briefHour: null,
        nudgesEnabled: true,
        people: [],
        notes: [],
      },
    })) as unknown as AssistantToolsDeps['setAssistantProfile']
    const { tools } = build({ setAssistantProfile })

    const result = await tools.updateAssistantMemory(USER_ID, {
      homeLocation: 'Lisbon',
    })

    expect(setAssistantProfile).toHaveBeenCalledWith(USER_ID, {
      homeLocation: 'Lisbon',
    })
    expect(result.ok).toBe(true)
    expect(result.memory).toContain('Home: Lisbon')
  })

  it('reports { ok: false } from updateAssistantMemory when the user is missing', async () => {
    const setAssistantProfile = vi.fn(async () => {
      throw new NotFoundError('User')
    }) as unknown as AssistantToolsDeps['setAssistantProfile']
    const { tools } = build({ setAssistantProfile })

    const result = await tools.updateAssistantMemory(USER_ID, { addNote: 'x' })

    expect(result).toEqual({ ok: false, memory: '' })
  })

  it('rethrows a non-NotFound error from updateAssistantMemory', async () => {
    const setAssistantProfile = vi.fn(async () => {
      throw new Error('db down')
    }) as unknown as AssistantToolsDeps['setAssistantProfile']
    const { tools } = build({ setAssistantProfile })

    await expect(
      tools.updateAssistantMemory(USER_ID, { addNote: 'x' }),
    ).rejects.toThrow('db down')
  })

  it('honors an explicit agenda range and caps it at 180 days', async () => {
    const listCalendarEvents = vi.fn(
      async () => [],
    ) as unknown as AssistantToolsDeps['listCalendarEvents']
    const { tools } = build({ listCalendarEvents })

    await tools.getAgenda(USER_ID, {
      from: '2026-08-01T00:00:00Z',
      to: '2027-08-01T00:00:00Z',
    })

    const range = (
      listCalendarEvents as unknown as {
        mock: { calls: [string, { from: string; to: string }][] }
      }
    ).mock.calls[0]?.[1]
    expect(range?.from).toBe('2026-08-01T00:00:00.000Z')
    const cap = new Date(
      Date.parse('2026-08-01T00:00:00Z') + 180 * 24 * 60 * 60 * 1000,
    ).toISOString()
    expect(range?.to).toBe(cap)
  })

  it('falls back to now for an unparseable agenda date', async () => {
    const listCalendarEvents = vi.fn(
      async () => [],
    ) as unknown as AssistantToolsDeps['listCalendarEvents']
    const { tools } = build({ listCalendarEvents })

    await tools.getAgenda(USER_ID, { from: 'not-a-date' })

    const range = (
      listCalendarEvents as unknown as {
        mock: { calls: [string, { from: string; to: string }][] }
      }
    ).mock.calls[0]?.[1]
    expect(range?.from).toBe(NOW.toISOString())
  })

  it('reads today’s tasks and the user’s lists', async () => {
    const { tools } = build()

    expect((await tools.getToday(USER_ID)).tasks).toEqual([
      { id: 'task-1', title: 'Buy milk', status: 'pending' },
    ])
    expect((await tools.getLists(USER_ID)).lists).toEqual([
      { id: 'list-1', title: 'Today' },
      { id: 'list-9', title: 'Groceries' },
    ])
  })

  it('lists only the user’s own lists, never the daily ones', async () => {
    const { tools, deps } = build()

    await tools.getLists(USER_ID)

    expect(deps.listUserLists).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ type: 'standalone' }),
    )
  })

  it('adds a task to an explicit list without reading the board', async () => {
    const { tools, deps } = build()

    await tools.addTask(USER_ID, { title: 'Ship it', listId: 'list-9' })

    expect(deps.createTask).toHaveBeenCalledWith(USER_ID, {
      listId: 'list-9',
      title: 'Ship it',
    })
    expect(deps.getDailyBoard).not.toHaveBeenCalled()
  })

  it('falls back to today when the listId is not one of the user’s lists', async () => {
    const { tools, deps } = build()

    await tools.addTask(USER_ID, {
      title: 'Buy bread',
      listId: '00000000-0000-0000-0000-000000000000',
    })

    expect(deps.listListTasks).not.toHaveBeenCalled()
    expect(deps.createTask).toHaveBeenCalledWith(USER_ID, {
      listId: 'list-1',
      title: 'Buy bread',
    })
  })

  it('reports empty memory when the user has saved nothing', async () => {
    const { tools } = build()
    expect((await tools.getContext(USER_ID)).memory).toBe('')
  })

  it('falls back to the default timezone when the user is not found', async () => {
    const { tools } = build({ users: { findById: async () => null } })

    const ctx = await tools.getContext(USER_ID)

    expect(ctx.timezone).toBe('UTC')
    expect(ctx.memory).toBe('')
  })

  it('updates only the fields given, leaving times untouched', async () => {
    const { tools, deps } = build()

    await tools.updateEvent(USER_ID, 'e1', { title: 'Just a rename' })

    expect(deps.updateCalendarEvent).toHaveBeenCalledWith(USER_ID, 'e1', {
      title: 'Just a rename',
    })
  })

  it('delegates the remaining task, list, and subtask mutations', async () => {
    const { tools, deps } = build()

    await tools.reopenTask(USER_ID, 't1')
    expect(deps.updateTask).toHaveBeenCalledWith(USER_ID, 't1', {
      status: 'pending',
    })
    await tools.renameTask(USER_ID, 't1', 'New title')
    expect(deps.updateTask).toHaveBeenCalledWith(USER_ID, 't1', {
      title: 'New title',
    })
    await tools.deleteTask(USER_ID, 't1')
    expect(deps.deleteTask).toHaveBeenCalledWith(USER_ID, 't1')
    await tools.moveTaskToToday(USER_ID, 't1')
    expect(deps.bringTaskToToday).toHaveBeenCalledWith(USER_ID, 't1')

    expect(await tools.createList(USER_ID, 'Groceries')).toEqual({
      id: 'list-2',
    })
    expect(await tools.addSubtask(USER_ID, 't1', 'step')).toEqual({
      id: 'sub-1',
    })
    await tools.completeSubtask(USER_ID, 's1')
    expect(deps.updateSubtask).toHaveBeenCalledWith(USER_ID, 's1', {
      status: 'completed',
    })
  })

  it('delegates the remaining calendar mutations, normalizing times', async () => {
    const { tools, deps } = build()

    await tools.updateEvent(USER_ID, 'e1', {
      title: 'Renamed',
      startsAt: '2026-07-20T09:00:00-03:00',
    })
    expect(deps.updateCalendarEvent).toHaveBeenCalledWith(USER_ID, 'e1', {
      title: 'Renamed',
      startsAt: '2026-07-20T12:00:00.000Z',
    })

    await tools.rescheduleOccurrence(USER_ID, {
      seriesId: 's1',
      occurrenceStart: '2026-07-20T09:00:00-03:00',
      title: 'Haircut',
      startsAt: '2026-07-27T09:00:00-03:00',
      endsAt: '2026-07-27T10:00:00-03:00',
    })
    expect(deps.updateCalendarOccurrence).toHaveBeenCalledWith(USER_ID, 's1', {
      occurrenceStart: '2026-07-20T12:00:00.000Z',
      title: 'Haircut',
      startsAt: '2026-07-27T12:00:00.000Z',
      endsAt: '2026-07-27T13:00:00.000Z',
    })

    await tools.cancelOccurrence(USER_ID, {
      seriesId: 's1',
      occurrenceStart: '2026-07-20T09:00:00-03:00',
    })
    expect(deps.deleteCalendarOccurrence).toHaveBeenCalledWith(
      USER_ID,
      's1',
      '2026-07-20T12:00:00.000Z',
    )

    await tools.deleteEvent(USER_ID, 'e1')
    expect(deps.deleteCalendarEvent).toHaveBeenCalledWith(USER_ID, 'e1')
  })

  it('reads the weather through the provider', async () => {
    const { tools, deps } = build()
    const result = await tools.getWeather({ location: 'Lisbon' })
    expect(deps.weather.getForecast).toBeDefined()
    expect(result).toEqual({ ok: false, reason: 'unavailable' })
  })

  it('lists habits as compact summaries', async () => {
    const { tools } = build()

    const { habits } = await tools.getHabits(USER_ID)

    expect(habits).toEqual([
      {
        id: 'habit-1',
        title: 'Meditate',
        currentStreak: 3,
        doneToday: false,
        scheduledToday: true,
        active: true,
      },
    ])
  })

  it('adds a habit through the use case', async () => {
    const { tools, deps } = build()

    const result = await tools.addHabit(USER_ID, {
      title: 'Read',
      cadence: { kind: 'daily' },
    })

    expect(result).toEqual({ id: 'habit-1', added: true })
    expect(deps.createHabit).toHaveBeenCalledWith(USER_ID, {
      title: 'Read',
      cadence: { kind: 'daily' },
      checkinHour: null,
    })
  })

  it('reports { added: false } when the free habit cap is hit', async () => {
    const createHabit = vi.fn(async () => {
      throw new ForbiddenError('habit')
    }) as unknown as AssistantToolsDeps['createHabit']
    const { tools } = build({ createHabit })

    expect(
      await tools.addHabit(USER_ID, {
        title: 'Read',
        cadence: { kind: 'daily' },
      }),
    ).toEqual({ id: '', added: false })
  })

  it('rethrows a non-Forbidden error from addHabit', async () => {
    const createHabit = vi.fn(async () => {
      throw new Error('db down')
    }) as unknown as AssistantToolsDeps['createHabit']
    const { tools } = build({ createHabit })

    await expect(
      tools.addHabit(USER_ID, { title: 'Read', cadence: { kind: 'daily' } }),
    ).rejects.toThrow('db down')
  })

  it('logs a habit and returns the refreshed streak', async () => {
    const { tools, deps } = build()

    const result = await tools.logHabit(USER_ID, 'habit-1')

    expect(result).toEqual({ ok: true, currentStreak: 4, doneToday: true })
    expect(deps.logHabit).toHaveBeenCalledWith(USER_ID, 'habit-1', {})
  })

  it('maps agenda events into the user local zone', async () => {
    const listCalendarEvents = vi.fn(async () => [
      {
        id: 'event-1',
        title: 'Lunch',
        startsAt: '2026-07-20T15:00:00.000Z',
        endsAt: '2026-07-20T16:00:00.000Z',
        seriesId: null,
        occurrenceStart: null,
      },
    ]) as unknown as AssistantToolsDeps['listCalendarEvents']
    const { tools } = build({ listCalendarEvents })

    const { events } = await tools.getAgenda(USER_ID)

    expect(events[0]).toMatchObject({
      id: 'event-1',
      title: 'Lunch',
      startsAt: '2026-07-20T12:00:00-03:00',
      endsAt: '2026-07-20T13:00:00-03:00',
    })
  })

  it('findTime delegates to the use case and localizes the slots', async () => {
    const findFreeSlots = vi.fn(async () => [
      {
        startsAt: '2026-07-20T12:00:00.000Z',
        endsAt: '2026-07-20T13:00:00.000Z',
      },
    ]) as unknown as AssistantToolsDeps['findFreeSlots']
    const { tools } = build({ findFreeSlots })

    const result = await tools.findTime(USER_ID, { durationMin: 60 })

    expect(findFreeSlots).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ durationMin: 60 }),
    )
    // 12:00 UTC is 09:00 in Sao Paulo (UTC-3).
    expect(result.slots).toEqual([
      {
        startsAt: '2026-07-20T09:00:00-03:00',
        endsAt: '2026-07-20T10:00:00-03:00',
      },
    ])
  })
})

describe('makeAssistantTools booking surface', () => {
  it('exposes the booking tools it was given', async () => {
    const { tools } = build()
    expect((await tools.shareBookingLink('u')).url).toBe(
      'https://lifedeck.test/b/ana',
    )
  })
})
