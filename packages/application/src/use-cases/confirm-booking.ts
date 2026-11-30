import { z } from 'zod'
import { bookingScopeSchema } from '@/dtos/booking-dto'
import type { BookingRepository } from '@/ports/booking-repository'
import { requireOwnBooking } from '@/shared/booking-context'
import type { BookingLifecycle } from '@/shared/booking-records'
import { noticeModeOf, sessionsFrom } from '@/shared/booking-series'

type Dependencies = {
  bookings: Pick<BookingRepository, 'findById' | 'listBySeries'>
  lifecycle: Pick<BookingLifecycle, 'confirm'>
}

const confirmSchema = z.object({ scope: bookingScopeSchema.optional() })

export function makeConfirmBooking({ bookings, lifecycle }: Dependencies) {
  return async function confirmBooking(
    ownerId: string,
    bookingId: string,
    input: { scope?: 'one' | 'series' } = {},
  ): Promise<void> {
    const { scope } = confirmSchema.parse(input)
    const booking = await requireOwnBooking(bookings, ownerId, bookingId)
    const sessions =
      scope === 'series'
        ? await sessionsFrom(
            bookings,
            booking,
            session => session.status === 'pending',
          )
        : [booking]
    for (const [index, session] of sessions.entries()) {
      await lifecycle.confirm(session, noticeModeOf(index, sessions.length))
    }
  }
}
