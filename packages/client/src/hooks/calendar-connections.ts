import type { CalendarConnectionView } from '@lifedeck/application'
import { INLINE_ERROR, type HookDeps } from '@/hooks/deps'

export const calendarConnectionsKey = ['calendar-connections'] as const

type ConnectResult = { connected: boolean; connectionId: string }

export function createCalendarConnectionsHooks({
  request,
  useQuery,
  useMutation,
  useQueryClient,
}: HookDeps) {
  function useCalendarConnections(enabled = true) {
    return useQuery({
      queryKey: calendarConnectionsKey,
      queryFn: () =>
        request<CalendarConnectionView[]>('/api/v1/calendar/connections'),
      enabled,
    })
  }

  function useDisconnectCalendar() {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (id: string) =>
        request<{ disconnected: boolean }>(
          `/api/v1/calendar/connections/${id}`,
          { method: 'DELETE' },
        ),
      onSettled: () => {
        void queryClient.invalidateQueries({ queryKey: calendarConnectionsKey })
      },
    })
  }

  // Connect an Apple (iCloud) calendar with an app-specific password.
  function useConnectAppleCalendar() {
    const queryClient = useQueryClient()
    return useMutation({
      meta: INLINE_ERROR,
      mutationFn: (input: { email: string; appPassword: string }) =>
        request<ConnectResult>('/api/v1/calendar/apple/connect', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      onSettled: () => {
        void queryClient.invalidateQueries({ queryKey: calendarConnectionsKey })
      },
    })
  }

  // Connect a cal.com account with an API key (read-only import).
  function useConnectCalcomCalendar() {
    const queryClient = useQueryClient()
    return useMutation({
      meta: INLINE_ERROR,
      mutationFn: (input: { email: string; apiKey: string }) =>
        request<ConnectResult>('/api/v1/calendar/calcom/connect', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      onSettled: () => {
        void queryClient.invalidateQueries({ queryKey: calendarConnectionsKey })
      },
    })
  }

  function useSetDefaultCalendar() {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (id: string) =>
        request<{ isDefault: boolean }>(
          `/api/v1/calendar/connections/${id}/default`,
          { method: 'POST' },
        ),
      onSettled: () => {
        void queryClient.invalidateQueries({ queryKey: calendarConnectionsKey })
      },
    })
  }

  return {
    useCalendarConnections,
    useDisconnectCalendar,
    useConnectAppleCalendar,
    useConnectCalcomCalendar,
    useSetDefaultCalendar,
  }
}
