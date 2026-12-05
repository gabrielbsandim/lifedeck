import {
  videoProviderOf,
  type Booking,
  type BookingClient,
  type BookingPage,
  type BookingService,
} from '@lifedeck/domain'
import type { BookingClientRepository } from '@/ports/booking-client-repository'
import type { BookingPageRepository } from '@/ports/booking-page-repository'
import type { BookingRepository } from '@/ports/booking-repository'
import type { BookingServiceRepository } from '@/ports/booking-service-repository'
import type { BookingTokenSigner } from '@/ports/booking-token-signer'
import type { CalendarEventRepository } from '@/ports/calendar-event-repository'
import type { Clock } from '@/ports/clock'
import {
  toEmailLocale,
  type BookingNotice,
  type BookingNoticeKind,
  type EmailSender,
} from '@/ports/email-sender'
import type { BookingMeetings } from '@/shared/booking-meetings'
import { sessionsFrom } from '@/shared/booking-series'

export type BookingParts = {
  page: BookingPage
  service: BookingService
  client: BookingClient
}

type Dependencies = {
  pages: Pick<BookingPageRepository, 'findById'>
  services: Pick<BookingServiceRepository, 'findById'>
  clients: Pick<BookingClientRepository, 'findById'>
  emailSender: EmailSender
  tokens: BookingTokenSigner
  appUrl: string
  clock: Clock
  calendarEvents?: Pick<CalendarEventRepository, 'findById'>
  // Pushes the event right away so Google hands back the Meet link before the
  // email goes out; the queued push job would only run after it.
  pushCalendarEvent?: (ownerId: string, eventId: string) => Promise<unknown>
  meetings?: BookingMeetings
  bookings?: Pick<BookingRepository, 'listBySeries'>
}

export function makeBookingMailer({
  pages,
  services,
  clients,
  emailSender,
  tokens,
  appUrl,
  clock,
  calendarEvents,
  pushCalendarEvent,
  meetings,
  bookings,
}: Dependencies) {
  // Runs before the email check, so a client without an email still gets the
  // call created, and a cancelled booking still has its call deleted.
  async function videoMeetingUrl(
    booking: Booking,
    kind: BookingNoticeKind,
    parts: BookingParts,
  ): Promise<string | null> {
    const meet = parts.service.location.kind === 'online-meet'
    const video =
      videoProviderOf(parts.service.location.kind) !== null ||
      booking.meeting !== null ||
      meet
    if (!video || !meetings) {
      return null
    }
    return meetings.sync(booking, parts, kind, meet ? 'meet' : null)
  }

  async function meetingUrl(
    booking: Booking,
    service: BookingService,
  ): Promise<string | null> {
    const eventId = booking.calendarEventId
    if (
      service.location.kind !== 'online-meet' ||
      !eventId ||
      !booking.holdsSlot ||
      !calendarEvents
    ) {
      return null
    }
    const event = await calendarEvents.findById(eventId)
    if (
      !event?.conferenceRequested ||
      event.conferenceUrl ||
      !pushCalendarEvent
    ) {
      return event?.conferenceUrl ?? null
    }
    try {
      await pushCalendarEvent(booking.ownerId as string, eventId as string)
    } catch {
      return null
    }
    return (await calendarEvents.findById(eventId))?.conferenceUrl ?? null
  }

  async function partsOf(booking: Booking): Promise<BookingParts | null> {
    const [service, client] = await Promise.all([
      services.findById(booking.serviceId),
      clients.findById(booking.clientId),
    ])
    const page = service ? await pages.findById(service.pageId) : null
    if (!service || !client || !page) {
      return null
    }
    return { page, service, client }
  }

  // The link is pointless once the booking is released or over.
  function manageUrl(booking: Booking): string | null {
    if (!booking.holdsSlot || booking.endsAt <= clock.now()) {
      return null
    }
    const base = appUrl.replace(/\/$/, '')
    return `${base}/b/manage/${tokens.sign(booking.id as string)}`
  }

  // The sessions a series notice covers: this one and the later ones still in
  // the same state, so a cancel of "this and following" lists what it released.
  async function seriesSessions(booking: Booking) {
    if (!bookings) {
      return []
    }
    const sessions = await sessionsFrom(
      bookings,
      booking,
      session => session.status === booking.status,
    )
    return sessions.map(session => ({
      bookingId: session.id as string,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
    }))
  }

  async function sendToClient(
    booking: Booking,
    kind: BookingNoticeKind,
    parts: BookingParts,
    options: { series?: boolean } = {},
  ): Promise<void> {
    const { page, service, client } = parts
    // A Meet link the Google calendar made wins; the Meet API is the fallback.
    const calendarUrl = await meetingUrl(booking, service)
    const videoUrl =
      calendarUrl ?? (await videoMeetingUrl(booking, kind, parts))
    const props = booking.toJSON()
    const recipient = props.contactEmail ?? client.email
    if (!recipient) {
      return
    }
    const notice: BookingNotice = {
      kind,
      bookingId: props.id as string,
      serviceName: service.name,
      hostName: page.displayName,
      clientName: client.name,
      startsAt: props.startsAt,
      endsAt: props.endsAt,
      timeZone: props.clientTimezone ?? page.timezone,
      location: service.location,
      meetingUrl: videoUrl,
      manageUrl: manageUrl(booking),
      reason: props.cancelReason,
      sequence: Math.floor(props.updatedAt.getTime() / 1000),
      sessions: options.series ? await seriesSessions(booking) : [],
    }
    await emailSender.sendBookingNotice(
      recipient,
      notice,
      toEmailLocale(page.locale),
    )
  }

  return { partsOf, sendToClient, meetingUrl }
}

export type BookingMailer = ReturnType<typeof makeBookingMailer>
