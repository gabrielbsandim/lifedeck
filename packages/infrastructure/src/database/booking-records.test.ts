import { afterEach, describe, expect, it } from 'vitest'
import type { Booking, BookingClient } from '@lifedeck/domain'
import {
  isSlotTakenViolation,
  toBookingClientRecord as clientRecordWith,
  toBookingPageRecord,
  toBookingRecord as bookingRecordWith,
  toBookingServiceRecord,
  toCivilDate,
  toDomainBooking as bookingWith,
  toDomainBookingClient as clientWith,
  toDomainBookingPage,
  toDomainBookingService,
  toDomainOverride,
  type BookingClientRecord,
  type BookingPageRecord,
  type BookingRecord,
  type BookingServiceRow,
} from '@/database/booking-records'
import { createTokenCipher } from '@/crypto/token-cipher'

const PLAIN = createTokenCipher({ required: false })
const SEALED = createTokenCipher({ key: 'unit-test-secret', required: true })
let cipher = PLAIN

const toDomainBooking = (record: BookingRecord) => bookingWith(record, cipher)
const toBookingRecord = (booking: Booking) => bookingRecordWith(booking, cipher)
const toDomainBookingClient = (record: BookingClientRecord) =>
  clientWith(record, cipher)
const toBookingClientRecord = (client: BookingClient) =>
  clientRecordWith(client, cipher)

const NOW = new Date('2026-06-20T12:00:00.000Z')
const OWNER = '11111111-1111-4111-8111-111111111111'
const PAGE = '22222222-2222-4222-8222-222222222222'

const PAGE_RECORD: BookingPageRecord = {
  id: PAGE,
  ownerId: OWNER,
  slug: 'ana',
  displayName: 'Ana Lima',
  headline: null,
  timezone: 'America/Sao_Paulo',
  locale: 'pt',
  cancelNoticeMin: 60,
  active: true,
  createdAt: NOW,
  updatedAt: NOW,
}

const SERVICE_ROW: BookingServiceRow = {
  id: '33333333-3333-4333-8333-333333333333',
  ownerId: OWNER,
  pageId: PAGE,
  name: 'Private class',
  description: null,
  durationMin: 50,
  slotStepMin: 30,
  bufferBeforeMin: 0,
  bufferAfterMin: 10,
  minNoticeMin: 120,
  maxHorizonDays: 30,
  maxPerDay: null,
  location: { kind: 'online-link', url: 'https://zoom.us/j/1' },
  priceLabel: 'R$ 80',
  requiresApproval: false,
  allowRecurring: false,
  active: true,
  position: 0,
  createdAt: NOW,
  updatedAt: NOW,
}

const CLIENT_RECORD: BookingClientRecord = {
  id: '44444444-4444-4444-8444-444444444444',
  ownerId: OWNER,
  name: 'João',
  email: 'joao@mail.com',
  phone: '+5511987654321',
  notes: null,
  createdAt: NOW,
  updatedAt: NOW,
}

const BOOKING_RECORD: BookingRecord = {
  id: '55555555-5555-4555-8555-555555555555',
  ownerId: OWNER,
  serviceId: SERVICE_ROW.id,
  clientId: CLIENT_RECORD.id,
  startsAt: new Date('2026-06-22T13:00:00.000Z'),
  endsAt: new Date('2026-06-22T13:50:00.000Z'),
  status: 'confirmed',
  source: 'public',
  calendarEventId: null,
  meetingProvider: null,
  meetingExternalId: null,
  meetingUrl: null,
  seriesId: null,
  clientTimezone: 'Europe/Lisbon',
  contactEmail: null,
  note: null,
  cancelReason: null,
  createdAt: NOW,
  updatedAt: NOW,
}

describe('booking records', () => {
  it('round-trips a page, a service, a client and a booking', () => {
    expect(toBookingPageRecord(toDomainBookingPage(PAGE_RECORD))).toEqual(
      PAGE_RECORD,
    )
    expect(toBookingServiceRecord(toDomainBookingService(SERVICE_ROW))).toEqual(
      SERVICE_ROW,
    )
    expect(toBookingClientRecord(toDomainBookingClient(CLIENT_RECORD))).toEqual(
      CLIENT_RECORD,
    )
    const inSeries = {
      ...BOOKING_RECORD,
      seriesId: '99999999-9999-4999-8999-999999999999',
    }
    expect(toBookingRecord(toDomainBooking(inSeries))).toEqual(inSeries)
    expect(toBookingRecord(toDomainBooking(BOOKING_RECORD))).toEqual(
      BOOKING_RECORD,
    )
    const linked = { ...BOOKING_RECORD, calendarEventId: PAGE }
    expect(toDomainBooking(linked).calendarEventId).toBe(PAGE)
    const withCall = {
      ...BOOKING_RECORD,
      meetingProvider: 'zoom',
      meetingExternalId: '881',
      meetingUrl: 'https://zoom.us/j/881',
    }
    expect(toDomainBooking(withCall).meeting).toEqual({
      provider: 'zoom',
      externalId: '881',
      joinUrl: 'https://zoom.us/j/881',
    })
    expect(toBookingRecord(toDomainBooking(withCall))).toEqual(withCall)
    expect(
      toDomainBooking({ ...withCall, meetingProvider: 'webex' }).meeting,
    ).toBeNull()
    expect(
      toDomainBooking({ ...withCall, meetingUrl: null }).meeting,
    ).toBeNull()
  })

  it('refuses a service row whose location JSON is broken', () => {
    expect(() =>
      toDomainBookingService({ ...SERVICE_ROW, location: null }),
    ).toThrow('Location')
    expect(() =>
      toDomainBookingService({
        ...SERVICE_ROW,
        location: { kind: 'online-link' },
      }),
    ).toThrow('Meeting link')
  })

  it('refuses a booking row with an unknown status or source', () => {
    expect(() =>
      toDomainBooking({ ...BOOKING_RECORD, status: 'lost' }),
    ).toThrow('lost/public')
    expect(() =>
      toDomainBooking({ ...BOOKING_RECORD, source: 'email' }),
    ).toThrow('confirmed/email')
  })

  describe('with a cipher key', () => {
    afterEach(() => {
      cipher = PLAIN
    })

    it('stores the client notes and the booking note encrypted', () => {
      cipher = SEALED
      const client = toDomainBookingClient({
        ...CLIENT_RECORD,
        notes: 'Allergic to latex.',
      })
      const booking = toDomainBooking({
        ...BOOKING_RECORD,
        note: 'First visit.',
      })

      const clientRecord = toBookingClientRecord(client)
      const bookingRecord = toBookingRecord(booking)

      expect(clientRecord.notes).toMatch(/^enc:v1:/)
      expect(clientRecord.notes).not.toContain('latex')
      expect(bookingRecord.note).toMatch(/^enc:v1:/)
      expect(toDomainBookingClient(clientRecord).toJSON().notes).toBe(
        'Allergic to latex.',
      )
      expect(toDomainBooking(bookingRecord).toJSON().note).toBe('First visit.')
    })

    it('reads a row written before encryption as it is', () => {
      cipher = SEALED

      expect(
        toDomainBookingClient({ ...CLIENT_RECORD, notes: 'Plain.' }).toJSON()
          .notes,
      ).toBe('Plain.')
    })
  })

  it('reads an override from its civil date and JSON windows', () => {
    const date = toCivilDate('2026-12-24')
    expect(date.toISOString()).toBe('2026-12-24T00:00:00.000Z')
    expect(
      toDomainOverride({
        date,
        windows: [{ startMinute: 480, endMinute: 720 }],
      }),
    ).toEqual({
      date: '2026-12-24',
      windows: [{ startMinute: 480, endMinute: 720 }],
    })
    expect(toDomainOverride({ date, windows: null }).windows).toEqual([])
  })

  it('recognizes the exclusion violation and nothing else', () => {
    expect(
      isSlotTakenViolation(
        new Error('violates exclusion constraint "bookings_no_overlap"'),
      ),
    ).toBe(true)
    expect(isSlotTakenViolation(new Error('code: 23P01'))).toBe(true)
    expect(isSlotTakenViolation(new Error('unique constraint'))).toBe(false)
    expect(isSlotTakenViolation('23P01')).toBe(false)
  })
})
