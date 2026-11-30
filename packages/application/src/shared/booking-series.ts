import {
  expandBookingSeries,
  validateBookingRepeat,
  type Booking,
  type BookingPage,
  type BookingRepeatInput,
  type BookingService,
} from '@lifedeck/domain'
import type { BookingRepository } from '@/ports/booking-repository'
import type { BookingLifecycle, NoticeMode } from '@/shared/booking-records'
import {
  isSlotOpen,
  type ServiceSlots,
  type SlotOptions,
} from '@/shared/booking-slots'

const MINUTE_MS = 60_000

export type SeriesOccurrence = { startsAt: Date; endsAt: Date; open: boolean }

export async function planSeries(input: {
  serviceSlots: ServiceSlots
  page: BookingPage
  service: BookingService
  firstStart: Date
  repeat: BookingRepeatInput
  maxSessions: number
  // The slot rules for the first session and for the ones after it.
  first: SlotOptions | 'skip'
  later: SlotOptions | 'skip'
}): Promise<SeriesOccurrence[]> {
  const repeat = validateBookingRepeat(input.repeat, input.maxSessions)
  const starts = expandBookingSeries({
    firstStart: input.firstStart,
    timeZone: input.page.timezone,
    repeat,
    maxSessions: input.maxSessions,
  })
  return Promise.all(
    starts.map(async (startsAt, index) => {
      const rule = index === 0 ? input.first : input.later
      const open =
        rule === 'skip' ||
        (await isSlotOpen(
          input.serviceSlots,
          input.page,
          input.service,
          startsAt,
          rule,
        ))
      const endsAt = new Date(
        startsAt.getTime() + input.service.durationMin * MINUTE_MS,
      )
      return { startsAt, endsAt, open }
    }),
  )
}

export function noticeModeOf(index: number, total: number): NoticeMode {
  if (total === 1) {
    return 'single'
  }
  return index === 0 ? 'lead' : 'quiet'
}

/**
 * The session itself first, then the later sessions of its series that pass
 * `keep`; a booking outside a series is only itself.
 */
export async function sessionsFrom(
  bookings: Pick<BookingRepository, 'listBySeries'>,
  booking: Booking,
  keep: (session: Booking) => boolean,
): Promise<Booking[]> {
  if (!booking.seriesId) {
    return [booking]
  }
  const all = await bookings.listBySeries(booking.seriesId)
  const later = all.filter(
    session =>
      session.id !== booking.id &&
      session.startsAt.getTime() > booking.startsAt.getTime() &&
      keep(session),
  )
  return [booking, ...later]
}

export async function releaseSessions(
  lifecycle: Pick<BookingLifecycle, 'release'>,
  sessions: Booking[],
  outcome: 'cancelled' | 'declined',
  reason: string | null,
  byClient: boolean,
): Promise<void> {
  for (const [index, session] of sessions.entries()) {
    await lifecycle.release(
      session,
      outcome,
      reason,
      byClient,
      noticeModeOf(index, sessions.length),
    )
  }
}
