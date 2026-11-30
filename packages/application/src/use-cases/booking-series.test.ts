import { describe, expect, it } from 'vitest'
import { NotFoundError, SlotTakenError } from '@/errors/use-case-error'
import { BOOKING_NOTICE_JOB } from '@/shared/booking-jobs'
import {
  CLIENT_ID,
  OWNER,
  SERVICE_ID,
  STRANGER,
  bookingFixture,
} from '@/testing/booking-fixture'
import {
  makeHostBookingSeries,
  makePreviewPublicSeries,
} from '@/use-cases/booking-series'
import { makeCancelBooking } from '@/use-cases/cancel-booking'
import { makeCancelBookingByToken } from '@/use-cases/cancel-booking-by-token'
import { makeConfirmBooking } from '@/use-cases/confirm-booking'
import { makeCreateBookingForClient } from '@/use-cases/create-booking-for-client'
import { makeDeclineBooking } from '@/use-cases/decline-booking'
import { makeDeliverBookingNotice } from '@/use-cases/deliver-booking-notice'
import { makeGetManagedBooking } from '@/use-cases/get-managed-booking'
import { makeRequestBooking } from '@/use-cases/request-booking'

// The fixture page opens Mondays and Tuesdays 09:00 to 12:00 UTC.
const MONDAY_10 = '2026-06-22T10:00:00.000Z'
const MON_TUE = { weekdays: [1, 2], count: 4 }
const FOUR_SESSIONS = [
  '2026-06-22T10:00:00.000Z',
  '2026-06-23T10:00:00.000Z',
  '2026-06-29T10:00:00.000Z',
  '2026-06-30T10:00:00.000Z',
]

async function setup(settings = {}) {
  const fx = bookingFixture()
  await fx.seedPage(settings)
  await fx.seedClient()
  const series = makeHostBookingSeries(fx)
  return {
    fx,
    series,
    book: (extra = {}) =>
      series.create(OWNER, {
        serviceId: SERVICE_ID,
        clientId: CLIENT_ID,
        startsAt: MONDAY_10,
        repeat: MON_TUE,
        ...extra,
      }),
  }
}

const notices = (fx: ReturnType<typeof bookingFixture>) =>
  fx.jobs.filter(job => job.type === BOOKING_NOTICE_JOB)

const request = (fx: ReturnType<typeof bookingFixture>, extra = {}) =>
  makeRequestBooking(fx)('ana', {
    serviceId: SERVICE_ID,
    startsAt: MONDAY_10,
    name: 'Maria',
    email: 'maria@mail.com',
    repeat: MON_TUE,
    ...extra,
  })

describe('host booking series', () => {
  it('books every session under one series with a single notice', async () => {
    const { fx, book } = await setup()
    const result = await book()
    expect(result.booked.map(item => item.startsAt)).toEqual(FOUR_SESSIONS)
    expect(result.skipped).toEqual([])
    expect(new Set(result.booked.map(item => item.seriesId))).toEqual(
      new Set([result.seriesId]),
    )
    expect(notices(fx).map(job => job.payload.series)).toEqual([true])
  })

  it('previews the clashes and skips them when booking', async () => {
    const { fx, series, book } = await setup()
    await fx.seedEvent('2026-06-23T10:00:00.000Z', '2026-06-23T11:00:00.000Z')
    const preview = await series.preview(OWNER, {
      serviceId: SERVICE_ID,
      startsAt: MONDAY_10,
      repeat: MON_TUE,
    })
    expect(preview.occurrences.map(item => item.open)).toEqual([
      true,
      false,
      true,
      true,
    ])
    const result = await book()
    expect(result.booked).toHaveLength(3)
    expect(result.skipped).toEqual([FOUR_SESSIONS[1]])
  })

  it('books over closed hours when the host overrides, skipping held slots', async () => {
    const { fx, book } = await setup()
    await makeCreateBookingForClient(fx)(OWNER, {
      serviceId: SERVICE_ID,
      clientId: CLIENT_ID,
      startsAt: FOUR_SESSIONS[1]!,
    })
    const result = await book({
      repeat: { weekdays: [1, 2, 3], count: 3 },
      overrideAvailability: true,
    })
    expect(result.booked.map(item => item.startsAt)).toEqual([
      MONDAY_10,
      '2026-06-24T10:00:00.000Z',
    ])
    expect(result.skipped).toEqual([FOUR_SESSIONS[1]])
  })

  it('refuses when no session is open, and guards ownership', async () => {
    const { fx, book } = await setup()
    await expect(
      book({
        startsAt: '2026-06-24T10:00:00.000Z',
        repeat: { weekdays: [3], count: 2 },
      }),
    ).rejects.toThrow(SlotTakenError)
    await expect(
      makeHostBookingSeries(fx).create(STRANGER, {
        serviceId: SERVICE_ID,
        clientId: CLIENT_ID,
        startsAt: MONDAY_10,
        repeat: MON_TUE,
      }),
    ).rejects.toThrow(NotFoundError)
    await expect(
      book({ clientId: '66666666-6666-4666-8666-666666666666' }),
    ).rejects.toThrow(NotFoundError)
    const service = (await fx.services.findById(SERVICE_ID))!
    service.archive(new Date())
    await fx.services.save(service)
    await expect(book()).rejects.toThrow(NotFoundError)
  })

  it('stops on an error other than a taken slot', async () => {
    const fx = bookingFixture()
    await fx.seedPage()
    await fx.seedClient()
    const series = makeHostBookingSeries({
      ...fx,
      lifecycle: {
        open: async () => {
          throw new Error('database down')
        },
      },
    })
    await expect(
      series.create(OWNER, {
        serviceId: SERVICE_ID,
        clientId: CLIENT_ID,
        startsAt: MONDAY_10,
        repeat: MON_TUE,
      }),
    ).rejects.toThrow('database down')
  })
})

describe('scoped actions on a series', () => {
  it('cancels this and the following sessions with one notice', async () => {
    const { fx, book } = await setup()
    const { booked } = await book()
    fx.jobs.length = 0
    await makeCancelBooking(fx)(OWNER, booked[1]!.id, { scope: 'series' })
    const statuses = await Promise.all(
      booked.map(
        async item => (await fx.bookings.findById(item.id as never))!.status,
      ),
    )
    expect(statuses).toEqual([
      'confirmed',
      'cancelled',
      'cancelled',
      'cancelled',
    ])
    expect(notices(fx).map(job => job.payload.series)).toEqual([true])
  })

  it('cancels one session by default, and a single booking only itself', async () => {
    const { fx, book } = await setup()
    const { booked } = await book()
    await makeCancelBooking(fx)(OWNER, booked[0]!.id)
    expect(
      (await fx.bookings.listBySeries(booked[0]!.seriesId as never)).map(
        b => b.status,
      ),
    ).toEqual(['cancelled', 'confirmed', 'confirmed', 'confirmed'])
    const single = await makeCreateBookingForClient(fx)(OWNER, {
      serviceId: SERVICE_ID,
      clientId: CLIENT_ID,
      startsAt: '2026-07-06T09:00:00.000Z',
    })
    await makeCancelBooking(fx)(OWNER, single.id, { scope: 'series' })
    expect((await fx.bookings.findById(single.id as never))!.status).toBe(
      'cancelled',
    )
  })

  it('confirms or declines the pending sessions of a client series', async () => {
    const fx = bookingFixture()
    await fx.seedPage({ requiresApproval: true, allowRecurring: true })
    await request(fx)
    const all = await fx.bookings.listBySeries(
      [
        ...(await fx.bookings.listByOwnerInRange(
          OWNER,
          new Date(0),
          new Date('2027-01-01'),
        )),
      ][0]!.seriesId!,
    )
    expect(all.map(b => b.status)).toEqual(Array(4).fill('pending'))
    await makeConfirmBooking(fx)(OWNER, all[0]!.id, { scope: 'series' })
    expect(all.map(b => b.status)).toEqual(Array(4).fill('confirmed'))

    const other = bookingFixture()
    await other.seedPage({ requiresApproval: true, allowRecurring: true })
    await request(other)
    const [first] = await other.bookings.listByOwnerInRange(
      OWNER,
      new Date(0),
      new Date('2027-01-01'),
    )
    await makeDeclineBooking(other)(OWNER, first!.id, { scope: 'series' })
    const declined = await other.bookings.listBySeries(first!.seriesId!)
    expect(declined.map(b => b.status)).toEqual(Array(4).fill('declined'))
  })

  it('lets the client see and cancel the rest of the series from its link', async () => {
    const fx = bookingFixture()
    await fx.seedPage({ allowRecurring: true })
    const result = await request(fx)
    expect(result.sessions).toBe(4)
    const view = await makeGetManagedBooking(fx)(result.manageToken)
    expect(view.seriesSessions).toBe(4)
    await makeCancelBookingByToken(fx)(result.manageToken, { scope: 'series' })
    const all = await fx.bookings.listBySeries(
      (await fx.bookings.findById(result.bookingId as never))!.seriesId!,
    )
    expect(all.map(b => b.status)).toEqual(Array(4).fill('cancelled'))
    expect(
      (
        await makeGetManagedBooking({ ...fx, bookings: undefined })(
          result.manageToken,
        )
      ).seriesSessions,
    ).toBe(0)
  })

  it('lists every session in the series notice email', async () => {
    const { fx, book } = await setup()
    await book()
    const [lead] = notices(fx)
    await makeDeliverBookingNotice(fx)(lead!.payload)
    const [sent] = fx.emailSender.bookingNotices
    expect(
      sent!.notice.sessions!.map(item => item.startsAt.toISOString()),
    ).toEqual(FOUR_SESSIONS)
  })
})

describe('client booking series', () => {
  it('refuses a repeat on a service that does not allow it', async () => {
    const fx = bookingFixture()
    await fx.seedPage()
    await expect(request(fx)).rejects.toThrow(NotFoundError)
    await expect(
      makePreviewPublicSeries(fx)('ana', {
        serviceId: SERVICE_ID,
        startsAt: MONDAY_10,
        repeat: MON_TUE,
      }),
    ).rejects.toThrow(NotFoundError)
  })

  it('books the whole set or nothing, past the horizon for later sessions', async () => {
    const fx = bookingFixture()
    await fx.seedPage({ allowRecurring: true, maxHorizonDays: 3 })
    const preview = await makePreviewPublicSeries(fx)('ana', {
      serviceId: SERVICE_ID,
      startsAt: MONDAY_10,
      repeat: MON_TUE,
    })
    expect(preview.occurrences.every(item => item.open)).toBe(true)
    await fx.seedEvent('2026-06-30T10:00:00.000Z', '2026-06-30T11:00:00.000Z')
    await expect(request(fx)).rejects.toThrow(SlotTakenError)
    expect(
      await fx.bookings.listByOwnerInRange(
        OWNER,
        new Date(0),
        new Date('2027-01-01'),
      ),
    ).toEqual([])
    await expect(
      request(fx, { repeat: { weekdays: [1], count: 13 } }),
    ).rejects.toThrow()
  })
})
