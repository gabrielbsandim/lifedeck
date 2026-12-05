import { describe, expect, it, vi } from 'vitest'
import {
  CONFIRMATION_TTL_MS,
  CONFIRMED_TOOLS,
  confirmationKey,
  isConfirmationRequest,
  makeConfirmationGate,
} from '@/shared/confirmed-actions'
import { InMemoryPendingActionStore } from '@/fallback/in-memory-pending-action-store'
import { FixedClock } from '@/testing/fakes'

const NOW = new Date('2026-07-20T12:00:00.000Z')
const USER = 'user-1'
const TASK = { taskId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301' }
const ASKED = { done: false, needsConfirmation: true }

function setup(now = NOW) {
  const pendingActions = new InMemoryPendingActionStore()
  const gateAt = (at: Date) =>
    makeConfirmationGate({ pendingActions, clock: new FixedClock(at) })
  const run = vi.fn().mockResolvedValue({ ok: true })
  return { pendingActions, gate: gateAt(now), gateAt, run }
}

const turn = (turnId: string, userId = USER) => ({ userId, turnId })

describe('confirmation gate', () => {
  it('does not run a destructive tool on the first call', async () => {
    const { gate, run } = setup()
    await expect(gate(turn('t1'), 'deleteTask', TASK, run)).resolves.toEqual(
      ASKED,
    )
    expect(run).not.toHaveBeenCalled()
  })

  it('does not run when the same turn calls again', async () => {
    const { gate, run } = setup()
    await gate(turn('t1'), 'deleteTask', TASK, run)
    await expect(gate(turn('t1'), 'deleteTask', TASK, run)).resolves.toEqual(
      ASKED,
    )
    expect(run).not.toHaveBeenCalled()
  })

  it('runs once when a later turn repeats the request', async () => {
    const { gate, run } = setup()
    await gate(turn('t1'), 'deleteTask', TASK, run)
    await expect(gate(turn('t2'), 'deleteTask', TASK, run)).resolves.toEqual({
      ok: true,
    })
    await expect(gate(turn('t3'), 'deleteTask', TASK, run)).resolves.toEqual(
      ASKED,
    )
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('does not run after the confirmation window closed', async () => {
    const { gate, gateAt, run } = setup()
    await gate(turn('t1'), 'deleteTask', TASK, run)
    const late = gateAt(new Date(NOW.getTime() + CONFIRMATION_TTL_MS))
    await expect(late(turn('t2'), 'deleteTask', TASK, run)).resolves.toEqual(
      ASKED,
    )
    expect(run).not.toHaveBeenCalled()
  })

  it('does not run for another target, another tool or another user', async () => {
    const { gate, run } = setup()
    await gate(turn('t1'), 'deleteTask', TASK, run)
    const other = { taskId: 'c3eaf406-7d8f-4e9a-ab12-3c4d5e6f7081' }
    await gate(turn('t2'), 'deleteTask', other, run)
    await gate(turn('t2'), 'deleteEvent', { eventId: TASK.taskId }, run)
    await gate(turn('t2', 'user-2'), 'deleteTask', TASK, run)
    expect(run).not.toHaveBeenCalled()
  })

  it('lets every other tool through untouched', async () => {
    const { gate, run } = setup()
    await expect(
      gate(turn('t1'), 'addTask', { title: 'x' }, run),
    ).resolves.toEqual({
      ok: true,
    })
    await gate(turn('t1'), 'undoActivity', { kind: 'habit', id: 'h1' }, run)
    await gate(turn('t1'), 'deleteTask', null, run)
    await gate(turn('t1'), 'toString', {}, run)
    expect(run).toHaveBeenCalledTimes(4)
  })

  it('asks before undoing a created task, which deletes it', async () => {
    const { gate, run } = setup()
    const input = { kind: 'created', id: TASK.taskId, title: 'x' }
    await expect(gate(turn('t1'), 'undoActivity', input, run)).resolves.toEqual(
      ASKED,
    )
  })

  it('takes a yes to the undo as a yes to deleting that same task', async () => {
    const { gate, run } = setup()
    const input = { kind: 'created', id: TASK.taskId, title: 'x' }
    await gate(turn('t1'), 'undoActivity', input, run)

    await expect(
      gate(turn('t2'), 'deleteTask', { taskId: 'another-task' }, run),
    ).resolves.toEqual(ASKED)
    await expect(gate(turn('t2'), 'deleteTask', TASK, run)).resolves.toEqual({
      ok: true,
    })
    expect(run).toHaveBeenCalledTimes(1)
  })
})

describe('confirmationKey', () => {
  it('ignores free text and the way a moment is written', () => {
    expect(
      confirmationKey('cancelBooking', { bookingId: 'b1', reason: 'sick' }),
    ).toBe(
      confirmationKey('cancelBooking', {
        bookingId: 'b1',
        reason: 'client is ill',
        scope: 'one',
      }),
    )
    expect(
      confirmationKey('rescheduleBooking', {
        bookingId: 'b1',
        startsAt: '2026-07-21T10:00:00-03:00',
      }),
    ).toBe(
      confirmationKey('rescheduleBooking', {
        bookingId: 'b1',
        startsAt: '2026-07-21T13:00:00.000Z',
      }),
    )
  })

  it('tells one booking scope and one occurrence from another', () => {
    expect(confirmationKey('cancelBooking', { bookingId: 'b1' })).not.toBe(
      confirmationKey('cancelBooking', { bookingId: 'b1', scope: 'series' }),
    )
    expect(
      confirmationKey('cancelOccurrence', {
        seriesId: 's1',
        occurrenceStart: 'not a date',
      }),
    ).toBe('["cancelOccurrence","s1","not a date"]')
  })

  it('covers the six destructive tools', () => {
    expect([...CONFIRMED_TOOLS].sort()).toEqual([
      'cancelBooking',
      'cancelOccurrence',
      'deleteEvent',
      'deleteTask',
      'rescheduleBooking',
      'undoActivity',
    ])
  })
})

describe('isConfirmationRequest', () => {
  it('recognizes only the gate answer', () => {
    expect(isConfirmationRequest(ASKED)).toBe(true)
    expect(isConfirmationRequest({ ok: true })).toBe(false)
    expect(isConfirmationRequest(null)).toBe(false)
    expect(isConfirmationRequest('needsConfirmation')).toBe(false)
  })
})
