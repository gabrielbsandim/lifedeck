import { describe, expect, it } from 'vitest'
import { buildAssistantToolset } from '@/messaging/assistant-toolset'
import { collectRecordedActions } from '@/messaging/turn-outcome'
import {
  USER_ID,
  runTool as run,
  spyTools,
} from '@/testing/spy-assistant-tools'

describe('buildAssistantToolset', () => {
  it('wires every read tool to the matching AssistantTools call', async () => {
    const tools = spyTools()
    const toolset = buildAssistantToolset(tools, USER_ID)

    expect(await run(toolset.getToday, {})).toEqual({ tasks: [] })
    expect(tools.getToday).toHaveBeenCalledWith(USER_ID)

    await run(toolset.getLists, {})
    expect(tools.getLists).toHaveBeenCalledWith(USER_ID)

    await run(toolset.getAgenda, { from: 'a', to: 'b' })
    expect(tools.getAgenda).toHaveBeenCalledWith(USER_ID, {
      from: 'a',
      to: 'b',
    })

    await run(toolset.getWeather, { location: 'Rio', from: 'x', to: 'y' })
    expect(tools.getWeather).toHaveBeenCalledWith({
      location: 'Rio',
      from: 'x',
      to: 'y',
    })
  })

  it('wires updateAssistantMemory through to the tools', async () => {
    const tools = spyTools()
    const toolset = buildAssistantToolset(tools, USER_ID)

    const result = await run(toolset.updateAssistantMemory, {
      homeLocation: 'Lisbon',
      addNote: 'prefers metric',
    })
    expect(tools.updateAssistantMemory).toHaveBeenCalledWith(USER_ID, {
      homeLocation: 'Lisbon',
      addNote: 'prefers metric',
    })
    expect(result).toEqual({ ok: true, memory: 'Home: Lisbon' })
  })

  it('wires every task and list tool through', async () => {
    const tools = spyTools()
    const toolset = buildAssistantToolset(tools, USER_ID)

    await run(toolset.addTask, { title: 'Buy milk', listId: 'list-9' })
    expect(tools.addTask).toHaveBeenCalledWith(USER_ID, {
      title: 'Buy milk',
      listId: 'list-9',
      completed: undefined,
    })

    await run(toolset.addTask, { title: 'Walk the dog', completed: true })
    expect(tools.addTask).toHaveBeenCalledWith(USER_ID, {
      title: 'Walk the dog',
      listId: undefined,
      completed: true,
    })

    await run(toolset.logActivity, {
      title: 'treinei',
      date: '2026-07-19',
    })
    expect(tools.logActivity).toHaveBeenCalledWith(USER_ID, {
      title: 'treinei',
      date: '2026-07-19',
    })

    await run(toolset.logActivity, {
      title: 'went to the gym',
      alsoKnownAs: ['academia', ' '],
    })
    expect(tools.logActivity).toHaveBeenLastCalledWith(USER_ID, {
      title: 'went to the gym',
      date: undefined,
      as: undefined,
      alsoKnownAs: ['academia'],
    })

    await run(toolset.logActivity, { title: 'passeamos', as: 'task' })
    expect(tools.logActivity).toHaveBeenLastCalledWith(USER_ID, {
      title: 'passeamos',
      date: undefined,
      as: 'task',
    })

    await run(toolset.logActivity, {
      title: 'treinei',
      date: '',
      as: 'auto',
    })
    expect(tools.logActivity).toHaveBeenLastCalledWith(USER_ID, {
      title: 'treinei',
      date: undefined,
      as: undefined,
    })

    await run(toolset.logActivity, { title: 'li', date: '2026-07-18}' })
    expect(tools.logActivity).toHaveBeenLastCalledWith(USER_ID, {
      title: 'li',
      date: '2026-07-18',
      as: undefined,
    })

    const log = {
      kind: 'habit',
      id: 'h1',
      title: 'Passear',
      date: '2026-07-19',
    }
    await run(toolset.undoActivity, log)
    expect(tools.undoActivity).toHaveBeenCalledWith(USER_ID, log)

    await run(toolset.completeTask, { taskId: 't1' })
    expect(tools.completeTask).toHaveBeenCalledWith(USER_ID, 't1')

    await run(toolset.reopenTask, { taskId: 't1' })
    expect(tools.reopenTask).toHaveBeenCalledWith(USER_ID, 't1')

    await run(toolset.renameTask, { taskId: 't1', title: 'New' })
    expect(tools.renameTask).toHaveBeenCalledWith(USER_ID, 't1', 'New')

    await run(toolset.deleteTask, { taskId: 't1' })
    expect(tools.deleteTask).toHaveBeenCalledWith(USER_ID, 't1')

    await run(toolset.moveTaskToToday, { taskId: 't1' })
    expect(tools.moveTaskToToday).toHaveBeenCalledWith(USER_ID, 't1')

    await run(toolset.createList, { title: 'Groceries' })
    expect(tools.createList).toHaveBeenCalledWith(USER_ID, 'Groceries')

    await run(toolset.addSubtask, { taskId: 't1', title: 'sub' })
    expect(tools.addSubtask).toHaveBeenCalledWith(USER_ID, 't1', 'sub')

    await run(toolset.completeSubtask, { subtaskId: 's1' })
    expect(tools.completeSubtask).toHaveBeenCalledWith(USER_ID, 's1')
  })

  it('wires the habit tools through', async () => {
    const tools = spyTools()
    const toolset = buildAssistantToolset(tools, USER_ID)

    await run(toolset.getHabits, {})
    expect(tools.getHabits).toHaveBeenCalledWith(USER_ID)

    await run(toolset.addHabit, {
      title: 'Meditate',
      cadence: { kind: 'daily' },
    })
    expect(tools.addHabit).toHaveBeenLastCalledWith(
      USER_ID,
      expect.objectContaining({
        title: 'Meditate',
        cadence: { kind: 'daily' },
      }),
    )

    await run(toolset.addHabit, {
      title: 'Run',
      cadence: { kind: 'weekdays', weekdays: [1, 3] },
      checkinHour: 7,
    })
    expect(tools.addHabit).toHaveBeenLastCalledWith(USER_ID, {
      title: 'Run',
      cadence: { kind: 'weekdays', weekdays: [1, 3] },
      checkinHour: 7,
    })

    await run(toolset.logHabit, { habitId: 'h1', done: true })
    expect(tools.logHabit).toHaveBeenLastCalledWith(
      USER_ID,
      'h1',
      expect.objectContaining({ done: true }),
    )
  })

  it('wires every calendar tool through', async () => {
    const tools = spyTools()
    const toolset = buildAssistantToolset(tools, USER_ID)

    await run(toolset.addEvent, {
      title: 'Lunch',
      startsAt: '2026-07-21T12:00:00-03:00',
      endsAt: '2026-07-21T13:00:00-03:00',
      reminders: [10],
    })
    expect(tools.addEvent).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ title: 'Lunch', reminders: [10] }),
    )

    await run(toolset.updateEvent, { eventId: 'e1', title: 'Moved' })
    expect(tools.updateEvent).toHaveBeenCalledWith(USER_ID, 'e1', {
      title: 'Moved',
    })

    await run(toolset.rescheduleOccurrence, {
      seriesId: 's1',
      occurrenceStart: '2026-07-21T12:00:00-03:00',
      title: 'Haircut',
      startsAt: '2026-07-21T15:00:00-03:00',
      endsAt: '2026-07-21T15:30:00-03:00',
    })
    expect(tools.rescheduleOccurrence).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ seriesId: 's1', title: 'Haircut' }),
    )

    await run(toolset.cancelOccurrence, {
      seriesId: 's1',
      occurrenceStart: '2026-07-21T12:00:00-03:00',
    })
    expect(tools.cancelOccurrence).toHaveBeenCalledWith(USER_ID, {
      seriesId: 's1',
      occurrenceStart: '2026-07-21T12:00:00-03:00',
    })

    await run(toolset.deleteEvent, { eventId: 'e1' })
    expect(tools.deleteEvent).toHaveBeenCalledWith(USER_ID, 'e1')

    await run(toolset.findTime, { durationMin: 60 })
    expect(tools.findTime).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ durationMin: 60 }),
    )
  })
})

describe('booking tools', () => {
  const CLIENT = '11111111-1111-4111-8111-111111111111'
  const SERVICE = '22222222-2222-4222-8222-222222222222'
  const BOOKING = '33333333-3333-4333-8333-333333333333'

  it('wires every booking tool through with the user id', async () => {
    const tools = spyTools()
    const set = buildAssistantToolset(tools, USER_ID)

    await run(set.findClient, { query: 'joao' })
    expect(tools.findClient).toHaveBeenCalledWith(USER_ID, 'joao')
    const client = { name: 'Bia', phone: '+5511912345678' }
    await run(set.addClient, client)
    expect(tools.addClient).toHaveBeenCalledWith(USER_ID, client)
    await run(set.listBookingSlots, { serviceId: SERVICE })
    expect(tools.listBookingSlots).toHaveBeenCalledWith(USER_ID, {
      serviceId: SERVICE,
    })
    const booking = {
      clientId: CLIENT,
      serviceId: SERVICE,
      startsAt: '2026-07-21T10:00:00-03:00',
    }
    await run(set.bookForClient, booking)
    expect(tools.bookForClient).toHaveBeenCalledWith(USER_ID, booking)
    await run(set.listMyBookings, { clientId: CLIENT })
    expect(tools.listMyBookings).toHaveBeenCalledWith(USER_ID, {
      clientId: CLIENT,
    })
    await run(set.cancelBooking, { bookingId: BOOKING })
    expect(tools.cancelBooking).toHaveBeenCalledWith(USER_ID, {
      bookingId: BOOKING,
    })
    const move = { bookingId: BOOKING, startsAt: '2026-07-22T10:00:00-03:00' }
    await run(set.rescheduleBooking, move)
    expect(tools.rescheduleBooking).toHaveBeenCalledWith(USER_ID, move)
    await run(set.shareBookingLink, {})
    expect(tools.shareBookingLink).toHaveBeenCalledWith(USER_ID)
  })

  it('refuses a client name where an id is expected', () => {
    const set = buildAssistantToolset(spyTools(), USER_ID)
    const schema = set.bookForClient.inputSchema as {
      safeParse: (value: unknown) => { success: boolean }
    }
    expect(
      schema.safeParse({
        clientId: 'João',
        serviceId: SERVICE,
        startsAt: '2026-07-21T10:00:00-03:00',
      }).success,
    ).toBe(false)
  })

  it('records booking mutations by the id in their input', () => {
    const recorded = collectRecordedActions([
      {
        toolResults: [
          {
            toolName: 'cancelBooking',
            input: { bookingId: BOOKING },
            output: { ok: true },
          },
          {
            toolName: 'listMyBookings',
            input: {},
            output: { bookings: [] },
          },
        ],
      },
    ])
    expect(recorded).toEqual([
      { tool: 'cancelBooking', id: BOOKING, title: '' },
    ])
  })
})
