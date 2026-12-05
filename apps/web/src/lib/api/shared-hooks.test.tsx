import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { hookDeps } from '@/lib/api/hook-deps'
import * as analytics from '@/lib/api/use-analytics'
import * as apiKeys from '@/lib/api/use-api-keys'
import * as calendarConnections from '@/lib/api/use-calendar-connections'
import * as calendarEvents from '@/lib/api/use-calendar-events'
import * as dailyBoard from '@/lib/api/use-daily-board'
import * as findTime from '@/lib/api/use-find-time'
import * as habits from '@/lib/api/use-habits'
import * as lists from '@/lib/api/use-lists'
import * as notifications from '@/lib/api/use-notifications'
import * as pairing from '@/lib/api/use-pairing'
import * as recurringTasks from '@/lib/api/use-recurring-tasks'
import * as share from '@/lib/api/use-share'
import * as sharedBoard from '@/lib/api/use-shared-board'
import * as subscription from '@/lib/api/use-subscription'
import * as subtasks from '@/lib/api/use-subtasks'
import { createWrapper, mockFetchOnce } from '@/lib/api/test-utils'

const WIRED: Record<string, Record<string, unknown>> = {
  analytics,
  apiKeys,
  calendarConnections,
  calendarEvents,
  dailyBoard,
  findTime,
  habits,
  lists,
  notifications,
  pairing,
  recurringTasks,
  share,
  sharedBoard,
  subscription,
  subtasks,
}

describe('shared hooks on the web transport', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends the session cookie with a shared hook request', async () => {
    const fetchMock = mockFetchOnce({ data: { id: 'list-1', title: 'Home' } })
    const { Wrapper } = createWrapper()

    const { result } = renderHook(() => lists.useList('list-1'), {
      wrapper: Wrapper,
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/lists/list-1',
      expect.objectContaining({ credentials: 'include' }),
    )
  })

  it.each(Object.entries(WIRED))('wires every hook of %s', (_, wired) => {
    const hooks = Object.entries(wired).filter(([name]) =>
      /^use[A-Z]/.test(name),
    )

    expect(hooks.length).toBeGreaterThan(0)
    expect(hooks.every(([, hook]) => typeof hook === 'function')).toBe(true)
  })

  it('hands the shared hooks the query hooks of this app', () => {
    expect(Object.keys(hookDeps).sort()).toEqual([
      'request',
      'requestPage',
      'useInfiniteQuery',
      'useMutation',
      'useQuery',
      'useQueryClient',
    ])
  })
})
