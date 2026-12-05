import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { userListsKey } from '@/hooks/lists'
import { createSharedBoardHooks, sharedBoardKey } from '@/hooks/shared-board'
import {
  createWrapper,
  mockFetchOnce,
  testDeps,
} from '@/testing/hook-test-utils'

const {
  useJoinSharedList,
  useSharedBoard,
  useSharedCreateTask,
  useSharedUpdateTask,
} = createSharedBoardHooks(testDeps)

const TOKEN = 'tok/en'
const ENCODED = 'tok%2Fen'

describe('shared board hooks', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reads the board by its encoded token', async () => {
    const board = { list: { id: 'list-1' }, tasks: [] }
    const fetchMock = mockFetchOnce({ data: board })
    const { Wrapper } = createWrapper()

    const { result } = renderHook(() => useSharedBoard(TOKEN), {
      wrapper: Wrapper,
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual(board)
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/v1/shared/${ENCODED}`,
      expect.any(Object),
    )
  })

  it('joins the list and refreshes the board and the list of lists', async () => {
    const fetchMock = mockFetchOnce({ data: { userId: 'u-1' } })
    const { Wrapper, queryClient } = createWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useJoinSharedList(TOKEN), {
      wrapper: Wrapper,
    })
    result.current.mutate()

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/v1/shared/${ENCODED}/join`,
      expect.objectContaining({ method: 'POST' }),
    )
    expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([
      sharedBoardKey(TOKEN),
      userListsKey,
    ])
  })

  it('creates a task and refreshes the board', async () => {
    const fetchMock = mockFetchOnce({ data: { id: 't-1' } })
    const { Wrapper, queryClient } = createWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const input = { listId: 'list-1', title: 'Buy flowers' }

    const { result } = renderHook(() => useSharedCreateTask(TOKEN), {
      wrapper: Wrapper,
    })
    result.current.mutate(input)

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/tasks',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(input) }),
    )
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sharedBoardKey(TOKEN) })
  })

  it('updates a task and refreshes the board', async () => {
    const fetchMock = mockFetchOnce({ data: { id: 't-1' } })
    const { Wrapper, queryClient } = createWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useSharedUpdateTask(TOKEN), {
      wrapper: Wrapper,
    })
    result.current.mutate({ id: 't-1', input: { title: 'Buy roses' } })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/tasks/t-1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ title: 'Buy roses' }),
      }),
    )
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sharedBoardKey(TOKEN) })
  })
})
