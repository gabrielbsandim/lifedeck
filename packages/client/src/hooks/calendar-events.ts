import type {
  CalendarEventView,
  CreateCalendarEventInput,
  UpdateCalendarEventInput,
  UpdateCalendarOccurrenceInput,
} from '@lifedeck/application'
import type { CalendarRange } from '@/calendar-view'
import { keepPrevious, type HookDeps } from '@/hooks/deps'

export const calendarEventsKey = (range: CalendarRange) =>
  ['calendar-events', range.from, range.to] as const

export function createCalendarEventsHooks({
  request,
  useQuery,
  useMutation,
  useQueryClient,
}: HookDeps) {
  function useCalendarEvents(range: CalendarRange, enabled = true) {
    return useQuery({
      queryKey: calendarEventsKey(range),
      queryFn: () =>
        request<CalendarEventView[]>(
          `/api/v1/calendar/events?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`,
        ),
      enabled,
      placeholderData: keepPrevious,
    })
  }

  function useCreateCalendarEvent(
    range: CalendarRange,
    options: { inlineError?: boolean } = {},
  ) {
    const queryClient = useQueryClient()
    return useMutation({
      meta: { inlineError: options.inlineError },
      mutationFn: (input: CreateCalendarEventInput) =>
        request<CalendarEventView>('/api/v1/calendar/events', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      onSettled: () => {
        void queryClient.invalidateQueries({
          queryKey: calendarEventsKey(range),
        })
      },
    })
  }

  function useUpdateCalendarEvent(range: CalendarRange) {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: ({
        id,
        input,
      }: {
        id: string
        input: UpdateCalendarEventInput
      }) =>
        request<CalendarEventView>(`/api/v1/calendar/events/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(input),
        }),
      onSettled: () => {
        void queryClient.invalidateQueries({
          queryKey: calendarEventsKey(range),
        })
      },
    })
  }

  function useDeleteCalendarEvent(range: CalendarRange) {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (id: string) =>
        request<{ deleted: boolean }>(`/api/v1/calendar/events/${id}`, {
          method: 'DELETE',
        }),
      onSettled: () => {
        void queryClient.invalidateQueries({
          queryKey: calendarEventsKey(range),
        })
      },
    })
  }

  // Edit a single occurrence of a recurring series ("this event only").
  function useUpdateCalendarOccurrence(range: CalendarRange) {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: ({
        seriesId,
        input,
      }: {
        seriesId: string
        input: UpdateCalendarOccurrenceInput
      }) =>
        request<CalendarEventView>(
          `/api/v1/calendar/events/${seriesId}/occurrences`,
          { method: 'POST', body: JSON.stringify(input) },
        ),
      onSettled: () => {
        void queryClient.invalidateQueries({
          queryKey: calendarEventsKey(range),
        })
      },
    })
  }

  // Remove a single occurrence of a recurring series ("this event only").
  function useDeleteCalendarOccurrence(range: CalendarRange) {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: ({
        seriesId,
        occurrenceStart,
      }: {
        seriesId: string
        occurrenceStart: string
      }) =>
        request<{ deleted: boolean }>(
          `/api/v1/calendar/events/${seriesId}/occurrences?occurrenceStart=${encodeURIComponent(occurrenceStart)}`,
          { method: 'DELETE' },
        ),
      onSettled: () => {
        void queryClient.invalidateQueries({
          queryKey: calendarEventsKey(range),
        })
      },
    })
  }

  return {
    useCalendarEvents,
    useCreateCalendarEvent,
    useUpdateCalendarEvent,
    useDeleteCalendarEvent,
    useUpdateCalendarOccurrence,
    useDeleteCalendarOccurrence,
  }
}
