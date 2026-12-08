import { describe, expect, it, vi } from 'vitest'
import {
  BookingClient,
  CalendarEvent,
  VideoConnection,
  asEntityId,
  type Booking,
} from '@lifedeck/domain'
import type { BookingNoticeKind } from '@/ports/email-sender'
import { makeBookingMeetings } from '@/shared/booking-meetings'
import { makeBookingMailer } from '@/shared/booking-notice'
import {
  APP_URL,
  BOOKING_NOW,
  OWNER,
  SERVICE_ID,
  bookingFixture,
} from '@/testing/booking-fixture'
import {
  FakeVideoMeetingProvider,
  fakeVideoRegistry,
} from '@/testing/fake-video-meeting-provider'
import { InMemoryVideoConnectionRepository } from '@/testing/in-memory-video-connection-repository'
import { toBookingView } from '@/mappers/booking-mapper'
import { makeGetManagedBooking } from '@/use-cases/get-managed-booking'
import { makeRequestBooking } from '@/use-cases/request-booking'

const TUESDAY_10 = '2026-06-23T10:00:00.000Z'
const ZOOM_URL = 'https://zoom.test/j/1'

async function setup(
  options: {
    kind?: 'online-zoom' | 'online-teams' | 'online-meet'
    requiresApproval?: boolean
    connected?: boolean
    configured?: boolean
    expired?: boolean
    email?: null
    name?: null
  } = {},
) {
  const fx = bookingFixture()
  const kind = options.kind ?? 'online-zoom'
  await fx.seedPage({
    location: { kind },
    requiresApproval: options.requiresApproval ?? false,
    ...(options.name === null ? { name: null } : {}),
  })
  const providerOf = {
    'online-zoom': 'zoom',
    'online-teams': 'teams',
    'online-meet': 'meet',
  } as const
  const provider = new FakeVideoMeetingProvider(providerOf[kind])
  const videoConnections = new InMemoryVideoConnectionRepository()
  if (options.connected !== false) {
    await videoConnections.save(
      VideoConnection.create({
        id: asEntityId('77777777-7777-4777-8777-777777777777'),
        ownerId: OWNER,
        provider: provider.provider,
        externalAccountId: 'account-1',
        accountEmail: 'ana@example.com',
        accessToken: 'stored-access',
        refreshToken: 'stored-refresh',
        tokenExpiresAt: options.expired
          ? BOOKING_NOW
          : new Date('2099-01-01T00:00:00.000Z'),
        now: BOOKING_NOW,
      }),
    )
  }
  const setEventLocation = vi.fn(async () => undefined)
  const meetings = makeBookingMeetings({
    bookings: fx.bookings,
    videoConnections,
    videoProviders:
      options.configured === false
        ? fakeVideoRegistry()
        : fakeVideoRegistry(provider),
    clock: fx.clock,
    logger: fx.logger,
    setEventLocation,
  })
  const mailer = makeBookingMailer({ ...fx, appUrl: APP_URL, meetings })
  const booked = await makeRequestBooking(fx)('ana', {
    serviceId: SERVICE_ID,
    startsAt: TUESDAY_10,
    name: 'João',
    email: 'joao@mail.com',
  })
  const booking = (await fx.bookings.findById(asEntityId(booked.bookingId)))!
  const client = (await fx.clients.findById(booking.clientId))!
  if (options.email === null) {
    await fx.clients.save(
      BookingClient.restore({ ...client.toJSON(), email: null }),
    )
  }

  async function notify(kind: BookingNoticeKind, target: Booking = booking) {
    const parts = await mailer.partsOf(target)
    await mailer.sendToClient(target, kind, parts!)
    return fx.emailSender.bookingNotices.at(-1)?.notice.meetingUrl
  }

  return {
    fx,
    provider,
    videoConnections,
    setEventLocation,
    meetings,
    booking,
    notify,
  }
}

describe('Zoom and Teams calls on a booking', () => {
  it('names the call after the host when the service has no name', async () => {
    const { provider, notify } = await setup({ name: null })
    await notify('confirmed')
    expect(provider.created[0]?.input.title).toBe('Ana Lima · João')
  })

  it('creates the call on confirmation and hands the link everywhere', async () => {
    const { fx, provider, booking, setEventLocation, notify } = await setup()
    expect(await notify('confirmed')).toBe(ZOOM_URL)
    expect(provider.created).toEqual([
      {
        accessToken: 'stored-access',
        input: {
          title: 'Aula · João',
          startsAt: booking.startsAt,
          endsAt: booking.endsAt,
          timeZone: 'UTC',
        },
      },
    ])
    expect(booking.meeting).toEqual({
      provider: 'zoom',
      externalId: 'meeting-1',
      joinUrl: ZOOM_URL,
    })
    expect(setEventLocation).toHaveBeenCalledWith(
      OWNER,
      booking.calendarEventId,
      ZOOM_URL,
    )
    expect(toBookingView(booking, null, null).meetingUrl).toBe(ZOOM_URL)
    const view = await makeGetManagedBooking(fx)(
      fx.tokens.sign(booking.id as string),
    )
    expect(view.location).toEqual({ kind: 'online-zoom', url: ZOOM_URL })

    expect(await notify('reminder')).toBe(ZOOM_URL)
    expect(provider.created).toHaveLength(1)
  })

  it('moves the call with the booking and deletes it on release', async () => {
    const { fx, provider, booking, notify } = await setup({
      kind: 'online-teams',
    })
    await notify('confirmed')
    const startsAt = new Date('2026-06-23T11:00:00.000Z')
    booking.reschedule(
      startsAt,
      new Date('2026-06-23T12:00:00.000Z'),
      BOOKING_NOW,
    )
    expect(await notify('rescheduled')).toBe('https://teams.test/j/1')
    expect(provider.updated).toEqual([
      expect.objectContaining({
        externalId: 'meeting-1',
        input: expect.objectContaining({ startsAt }),
      }),
    ])
    booking.cancel(null, BOOKING_NOW)
    expect(await notify('cancelled')).toBeNull()
    expect(provider.deleted).toEqual(['meeting-1'])
    expect(booking.meeting).toBeNull()
    expect((await fx.bookings.findById(booking.id))?.meeting).toBeNull()
  })

  it('waits for the host to approve before making a call', async () => {
    const { provider, booking, notify } = await setup({
      requiresApproval: true,
    })
    expect(await notify('requested')).toBeNull()
    expect(provider.created).toHaveLength(0)
    booking.confirm(BOOKING_NOW)
    expect(await notify('confirmed')).toBe(ZOOM_URL)
  })

  it('creates the call even when the client left no email', async () => {
    const { fx, provider, booking, notify } = await setup({ email: null })
    await notify('confirmed')
    expect(provider.created).toHaveLength(1)
    expect(booking.meeting?.joinUrl).toBe(ZOOM_URL)
    expect(fx.emailSender.bookingNotices).toHaveLength(0)
  })

  it('sends no link without a connected account or a configured app', async () => {
    const unconnected = await setup({ connected: false })
    expect(await unconnected.notify('confirmed')).toBeNull()
    const unconfigured = await setup({ configured: false })
    expect(await unconfigured.notify('confirmed')).toBeNull()
    expect(unconfigured.booking.meeting).toBeNull()
  })

  it('refreshes an expired token and keeps the rotated one', async () => {
    const { provider, videoConnections, notify } = await setup({
      expired: true,
    })
    await notify('confirmed')
    expect(provider.refreshed).toEqual(['stored-refresh'])
    expect(provider.created[0]?.accessToken).toBe('stored-refresh-access')
    const saved = await videoConnections.findByOwner(OWNER, 'zoom')
    expect(saved?.refreshToken).toBe('stored-refresh-next')
  })

  it('logs a provider failure and still sends the email', async () => {
    const { fx, provider, booking, notify } = await setup()
    provider.failWith = new Error('zoom down')
    expect(await notify('confirmed')).toBeNull()
    expect(fx.warnings).toContain('booking_meeting_failed')

    provider.failWith = null
    await notify('confirmed')
    provider.failWith = new Error('zoom down')
    expect(await notify('rescheduled')).toBe(ZOOM_URL)
    booking.cancel(null, BOOKING_NOW)
    expect(await notify('cancelled')).toBeNull()
  })

  it('still releases a call when the account was disconnected', async () => {
    const { provider, videoConnections, booking, notify } = await setup()
    await notify('confirmed')
    await videoConnections.delete(
      asEntityId('77777777-7777-4777-8777-777777777777'),
    )
    booking.cancel(null, BOOKING_NOW)
    await notify('cancelled')
    expect(provider.deleted).toHaveLength(0)
    expect(booking.meeting).toBeNull()
  })

  it('makes a Meet space only when the calendar gave no Meet link', async () => {
    const { fx, provider, booking, notify } = await setup({
      kind: 'online-meet',
    })
    const viaApi = await notify('confirmed')
    expect(provider.created).toHaveLength(1)
    expect(viaApi).toBe(booking.meeting?.joinUrl)

    const event = (await fx.calendarEvents.findById(booking.calendarEventId!))!
    await fx.calendarEvents.save(
      CalendarEvent.restore({
        ...event.toJSON(),
        conferenceUrl: 'https://meet.google.com/cal-link',
      }),
    )
    expect(await notify('reminder')).toBe('https://meet.google.com/cal-link')
    expect(provider.created).toHaveLength(1)
  })
})
