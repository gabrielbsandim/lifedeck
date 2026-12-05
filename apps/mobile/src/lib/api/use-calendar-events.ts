import { createCalendarEventsHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export { calendarEventsKey } from '@lifedeck/client'
export const {
  useCalendarEvents,
  useCreateCalendarEvent,
  useUpdateCalendarEvent,
  useDeleteCalendarEvent,
  useUpdateCalendarOccurrence,
  useDeleteCalendarOccurrence,
} = createCalendarEventsHooks(hookDeps)
