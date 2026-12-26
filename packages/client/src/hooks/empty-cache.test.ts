import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { createDailyBoardHooks, dailyBoardKey } from '@/hooks/daily-board'
import { createHabitsHooks } from '@/hooks/habits'
import { createListsHooks, listTasksKey } from '@/hooks/lists'
import { createSubtasksHooks, subtasksKey } from '@/hooks/subtasks'
import {
  createWrapper,
  mockFetchOnce,
  testDeps,
} from '@/testing/hook-test-utils'

const board = createDailyBoardHooks(testDeps)
const habits = createHabitsHooks(testDeps)
const lists = createListsHooks(testDeps)
const subtasks = createSubtasksHooks(testDeps)

const DATE = '2026-06-21'
const ID = '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed'
const UPDATE = { id: ID, input: { title: 'New' } }

const CASES = [
  [
    'board update',
    dailyBoardKey(DATE),
    () => board.useUpdateTask(DATE),
    UPDATE,
  ],
  [
    'board delete',
    dailyBoardKey(DATE),
    () => board.useDeleteDailyTask(DATE),
    ID,
  ],
  [
    'board reorder',
    dailyBoardKey(DATE),
    () => board.useReorderDailyTasks(DATE, ID),
    [ID],
  ],
  ['list reorder', listTasksKey(ID), () => lists.useReorderListTasks(ID), [ID]],
  ['list update', listTasksKey(ID), () => lists.useUpdateListTask(ID), UPDATE],
  ['list delete', listTasksKey(ID), () => lists.useDeleteListTask(ID), ID],
  [
    'subtask update',
    subtasksKey(ID),
    () => subtasks.useUpdateSubtask(ID, dailyBoardKey(DATE)),
    UPDATE,
  ],
  [
    'subtask delete',
    subtasksKey(ID),
    () => subtasks.useDeleteSubtask(ID, dailyBoardKey(DATE)),
    ID,
  ],
  [
    'subtask reorder',
    subtasksKey(ID),
    () => subtasks.useReorderSubtasks(ID, dailyBoardKey(DATE)),
    [ID],
  ],
] as const

describe('optimistic changes with nothing cached', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each(CASES)(
    '%s leaves the cache empty',
    async (_name, key, use, input) => {
      const { Wrapper, queryClient } = createWrapper()
      const { result } = renderHook(use as () => MutationLike, {
        wrapper: Wrapper,
      })

      mockFetchOnce({ data: {} })
      await result.current.mutateAsync(input)
      expect(queryClient.getQueryData(key)).toBeUndefined()

      mockFetchOnce({ error: { message: 'nope' } }, false, 422)
      await expect(result.current.mutateAsync(input)).rejects.toThrow('nope')
      expect(queryClient.getQueryData(key)).toBeUndefined()
    },
  )

  it('logs a habit with no details as an empty body', async () => {
    const fetchMock = mockFetchOnce({ data: {} })
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => habits.useLogHabit(), {
      wrapper: Wrapper,
    })
    await result.current.mutateAsync({ id: ID })
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/v1/habits/${ID}/logs`,
      expect.objectContaining({ method: 'POST', body: '{}' }),
    )
  })
})

type MutationLike = { mutateAsync: (input: unknown) => Promise<unknown> }
