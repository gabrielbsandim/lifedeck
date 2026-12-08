import {
  videoProviderOf,
  type Booking,
  type BookingMeeting,
  type VideoProviderName,
} from '@lifedeck/domain'
import type { BookingRepository } from '@/ports/booking-repository'
import type { Clock } from '@/ports/clock'
import type { BookingNoticeKind } from '@/ports/email-sender'
import type { Logger } from '@/ports/logger'
import type { VideoConnectionRepository } from '@/ports/video-connection-repository'
import type {
  VideoMeetingInput,
  VideoMeetingProviderRegistry,
} from '@/ports/video-meeting-provider'
import type { BookingParts } from '@/shared/booking-notice'
import { makeFreshVideoToken } from '@/shared/fresh-video-token'

type Dependencies = {
  bookings: Pick<BookingRepository, 'save'>
  videoConnections: Pick<VideoConnectionRepository, 'findByOwner' | 'save'>
  videoProviders: VideoMeetingProviderRegistry
  clock: Clock
  logger?: Logger
  // Writes the join link into the host's calendar event so it shows there too.
  setEventLocation?: (
    ownerId: string,
    eventId: string,
    location: string,
  ) => Promise<unknown>
}

/**
 * Keeps a booking's Zoom or Teams call in step with the booking. It runs from
 * the notice jobs, so a confirmation, a move or a release reaches the provider
 * once, and a failure never blocks the booking: the client just gets no link.
 */
export function makeBookingMeetings({
  bookings,
  videoConnections,
  videoProviders,
  clock,
  logger,
  setEventLocation,
}: Dependencies) {
  const freshVideoToken = makeFreshVideoToken({ videoConnections, clock })

  async function access(booking: Booking, name: VideoProviderName) {
    const provider = videoProviders.get(name, booking.ownerId as string)
    const connection = provider
      ? await videoConnections.findByOwner(booking.ownerId, name)
      : null
    if (!provider || !connection) {
      return null
    }
    return { provider, token: await freshVideoToken(connection, provider) }
  }

  function input(booking: Booking, parts: BookingParts): VideoMeetingInput {
    return {
      title: `${parts.service.name ?? parts.page.displayName} · ${parts.client.name}`,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      timeZone: parts.page.timezone,
    }
  }

  async function create(
    booking: Booking,
    parts: BookingParts,
    name: VideoProviderName,
  ): Promise<string | null> {
    const granted = await access(booking, name)
    if (!granted) {
      return null
    }
    const made = await granted.provider.createMeeting(
      granted.token,
      input(booking, parts),
    )
    booking.attachMeeting({ provider: name, ...made }, clock.now())
    await bookings.save(booking)
    const eventId = booking.calendarEventId
    if (eventId && setEventLocation) {
      await setEventLocation(
        booking.ownerId as string,
        eventId as string,
        made.joinUrl,
      )
    }
    return made.joinUrl
  }

  async function move(
    booking: Booking,
    parts: BookingParts,
    meeting: BookingMeeting,
  ): Promise<string> {
    const granted = await access(booking, meeting.provider)
    await granted?.provider.updateMeeting(
      granted.token,
      meeting.externalId,
      input(booking, parts),
    )
    return meeting.joinUrl
  }

  async function drop(booking: Booking, meeting: BookingMeeting) {
    const granted = await access(booking, meeting.provider)
    await granted?.provider.deleteMeeting(granted.token, meeting.externalId)
    booking.attachMeeting(null, clock.now())
    await bookings.save(booking)
    return null
  }

  async function step(
    booking: Booking,
    parts: BookingParts,
    kind: BookingNoticeKind,
    fallback: VideoProviderName | null,
  ): Promise<string | null> {
    const meeting = booking.meeting
    const name = videoProviderOf(parts.service.location.kind) ?? fallback
    if (meeting && !booking.holdsSlot) {
      return drop(booking, meeting)
    }
    if (meeting && kind === 'rescheduled') {
      return move(booking, parts, meeting)
    }
    if (meeting) {
      return meeting.joinUrl
    }
    if (!name || booking.status !== 'confirmed') {
      return null
    }
    return create(booking, parts, name)
  }

  async function sync(
    booking: Booking,
    parts: BookingParts,
    kind: BookingNoticeKind,
    // The provider to use when the location kind names none: Meet through its
    // own API when the calendar could not add a Meet link.
    fallback: VideoProviderName | null = null,
  ): Promise<string | null> {
    try {
      return await step(booking, parts, kind, fallback)
    } catch (error) {
      logger?.warn('booking_meeting_failed', {
        bookingId: booking.id as string,
        kind,
        error: error instanceof Error ? error.message : String(error),
      })
      return booking.holdsSlot ? (booking.meeting?.joinUrl ?? null) : null
    }
  }

  return { sync }
}

export type BookingMeetings = ReturnType<typeof makeBookingMeetings>
