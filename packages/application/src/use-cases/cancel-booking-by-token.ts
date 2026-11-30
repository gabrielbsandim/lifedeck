import {
  bookingReasonSchema,
  type BookingReasonInput,
  type ManagedBookingView,
} from '@/dtos/booking-dto'
import { ForbiddenError } from '@/errors/use-case-error'
import type { Clock } from '@/ports/clock'
import {
  clientCanChange,
  type LoadManagedBooking,
} from '@/shared/booking-context'
import type { BookingRepository } from '@/ports/booking-repository'
import type { BookingLifecycle } from '@/shared/booking-records'
import { releaseSessions, sessionsFrom } from '@/shared/booking-series'
import { toManagedBookingView } from '@/use-cases/get-managed-booking'

type Dependencies = {
  loadManagedBooking: LoadManagedBooking
  lifecycle: Pick<BookingLifecycle, 'release'>
  bookings: Pick<BookingRepository, 'listBySeries'>
  clock: Clock
}

export function makeCancelBookingByToken({
  loadManagedBooking,
  lifecycle,
  bookings,
  clock,
}: Dependencies) {
  return async function cancelBookingByToken(
    token: string,
    input: BookingReasonInput = {},
  ): Promise<ManagedBookingView> {
    const { reason, scope } = bookingReasonSchema.parse(input)
    const managed = await loadManagedBooking(token)
    if (!clientCanChange(managed.booking, managed.page, clock.now())) {
      throw new ForbiddenError('booking')
    }
    const now = clock.now()
    // A later session past the notice deadline stays booked, like a single one.
    const sessions =
      scope === 'series'
        ? await sessionsFrom(bookings, managed.booking, session =>
            clientCanChange(session, managed.page, now),
          )
        : [managed.booking]
    await releaseSessions(
      lifecycle,
      sessions,
      'cancelled',
      reason ?? null,
      true,
    )
    return toManagedBookingView(managed, clock.now())
  }
}
