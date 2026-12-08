import { MAX_SERIES_SESSIONS } from '@lifedeck/domain'
import {
  requestBookingSchema,
  type BookingRequestResult,
  type RequestBookingInput,
} from '@/dtos/booking-dto'
import { NotFoundError, SlotTakenError } from '@/errors/use-case-error'
import type { BookingTokenSigner } from '@/ports/booking-token-signer'
import type { IdGenerator } from '@/ports/id-generator'
import type { UnitOfWork } from '@/ports/unit-of-work'
import type { PublicPageLoader } from '@/shared/booking-context'
import type {
  BookingLifecycle,
  UpsertBookingClient,
} from '@/shared/booking-records'
import { noticeModeOf, planSeries } from '@/shared/booking-series'
import {
  isSlotOpen,
  type RefreshHostCalendar,
  type ServiceSlots,
} from '@/shared/booking-slots'
import { CLIENT_SERIES_RULES } from '@/use-cases/booking-series'

type Dependencies = {
  loader: PublicPageLoader
  serviceSlots: ServiceSlots
  refreshHostCalendar: RefreshHostCalendar
  upsertBookingClient: UpsertBookingClient
  lifecycle: Pick<BookingLifecycle, 'open'>
  tokens: BookingTokenSigner
  unitOfWork: UnitOfWork
  ids: IdGenerator
}

export function makeRequestBooking({
  loader,
  serviceSlots,
  refreshHostCalendar,
  upsertBookingClient,
  lifecycle,
  tokens,
  unitOfWork,
  ids,
}: Dependencies) {
  return async function requestBooking(
    slug: string,
    input: RequestBookingInput,
  ): Promise<BookingRequestResult> {
    const data = requestBookingSchema.parse(input)
    const page = await loader.page(slug)
    const service = await loader.service(page, data.serviceId)
    const startsAt = new Date(data.startsAt)

    if (data.repeat && !service.allowRecurring) {
      throw new NotFoundError('Recurring booking')
    }

    const fresh = await refreshHostCalendar(page.ownerId as string)
    // A single booking is a series of one: the same check, without repeats.
    const occurrences = data.repeat
      ? await planSeries({
          serviceSlots,
          page,
          service,
          firstStart: startsAt,
          repeat: data.repeat,
          maxSessions: MAX_SERIES_SESSIONS.client,
          ...CLIENT_SERIES_RULES,
        })
      : [
          {
            startsAt,
            open: await isSlotOpen(serviceSlots, page, service, startsAt),
          },
        ]
    // A client asked for the whole set; booking part of it would surprise them.
    if (occurrences.some(item => !item.open)) {
      throw new SlotTakenError()
    }

    const seriesId = data.repeat ? ids.generate() : null
    const bookings = await unitOfWork.run(async () => {
      const client = await upsertBookingClient(
        page.ownerId,
        { name: data.name, email: data.email, phone: data.phone },
        'public',
      )
      const typedEmail = data.email?.trim().toLowerCase() || null
      const contactEmail = typedEmail === client.email ? null : typedEmail
      const opened = []
      for (const [index, item] of occurrences.entries()) {
        opened.push(
          await lifecycle.open({
            page,
            service,
            client,
            startsAt: item.startsAt,
            source: 'public',
            requiresApproval: service.requiresApproval,
            clientTimezone: data.timezone,
            contactEmail,
            note: data.note,
            subject: data.subject,
            byClient: true,
            calendarStale: !fresh,
            seriesId,
            notice: noticeModeOf(index, occurrences.length),
          }),
        )
      }
      return opened
    })
    const booking = bookings[0]!
    return {
      bookingId: booking.id as string,
      status: booking.status,
      startsAt: booking.startsAt.toISOString(),
      endsAt: booking.endsAt.toISOString(),
      manageToken: tokens.sign(booking.id as string),
      sessions: bookings.length,
    }
  }
}
