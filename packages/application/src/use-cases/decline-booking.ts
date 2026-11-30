import {
  bookingReasonSchema,
  type BookingReasonInput,
} from '@/dtos/booking-dto'
import type { BookingRepository } from '@/ports/booking-repository'
import { requireOwnBooking } from '@/shared/booking-context'
import type { BookingLifecycle } from '@/shared/booking-records'
import { releaseSessions, sessionsFrom } from '@/shared/booking-series'

type Dependencies = {
  bookings: Pick<BookingRepository, 'findById' | 'listBySeries'>
  lifecycle: Pick<BookingLifecycle, 'release'>
}

export function makeDeclineBooking({ bookings, lifecycle }: Dependencies) {
  return async function declineBooking(
    ownerId: string,
    bookingId: string,
    input: BookingReasonInput = {},
  ): Promise<void> {
    const { reason, scope } = bookingReasonSchema.parse(input)
    const booking = await requireOwnBooking(bookings, ownerId, bookingId)
    const sessions =
      scope === 'series'
        ? await sessionsFrom(
            bookings,
            booking,
            session => session.status === 'pending',
          )
        : [booking]
    await releaseSessions(
      lifecycle,
      sessions,
      'declined',
      reason ?? null,
      false,
    )
  }
}
