import type { FindFreeSlotsInput, FreeSlotView } from '@lifedeck/application'
import { INLINE_ERROR, type HookDeps } from '@/hooks/deps'

export function createFindTimeHooks({ request, useMutation }: HookDeps) {
  // Smart scheduling: ask the backend for free slots of a given length. A
  // mutation (not a query) because it takes a body and is run on demand from the
  // "Find time" action; the caller books a chosen slot via useCreateCalendarEvent.
  function useFindTime() {
    return useMutation({
      meta: INLINE_ERROR,
      mutationFn: (input: FindFreeSlotsInput) =>
        request<FreeSlotView[]>('/api/v1/calendar/find-time', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
    })
  }

  return { useFindTime }
}
