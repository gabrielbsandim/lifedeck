import {
  MAX_SERIES_SESSIONS,
  asEntityId,
  type BookingSource,
} from '@lifedeck/domain'
import {
  createBookingSeriesSchema,
  previewBookingSeriesSchema,
  publicSeriesPreviewSchema,
  type BookingSeriesResult,
  type BookingView,
  type CreateBookingSeriesInput,
  type PreviewBookingSeriesInput,
  type PublicSeriesPreviewInput,
  type SeriesPreviewView,
} from '@/dtos/booking-dto'
import { NotFoundError, SlotTakenError } from '@/errors/use-case-error'
import { toBookingView } from '@/mappers/booking-mapper'
import type { BookingClientRepository } from '@/ports/booking-client-repository'
import type { BookingPageRepository } from '@/ports/booking-page-repository'
import type { BookingServiceRepository } from '@/ports/booking-service-repository'
import type { IdGenerator } from '@/ports/id-generator'
import {
  requireOwnPage,
  requireOwnService,
  type PublicPageLoader,
} from '@/shared/booking-context'
import type { BookingLifecycle } from '@/shared/booking-records'
import {
  noticeModeOf,
  planSeries,
  type SeriesOccurrence,
} from '@/shared/booking-series'
import type { ServiceSlots } from '@/shared/booking-slots'

function toPreview(occurrences: SeriesOccurrence[]): SeriesPreviewView {
  return {
    occurrences: occurrences.map(item => ({
      startsAt: item.startsAt.toISOString(),
      endsAt: item.endsAt.toISOString(),
      open: item.open,
    })),
  }
}

type HostDependencies = {
  pages: Pick<BookingPageRepository, 'findByOwner'>
  services: Pick<BookingServiceRepository, 'findById'>
  clients: Pick<BookingClientRepository, 'findById'>
  serviceSlots: ServiceSlots
  lifecycle: Pick<BookingLifecycle, 'open'>
  ids: IdGenerator
}

function hostRule(override: boolean | undefined) {
  return override === true ? ('skip' as const) : { asHost: true }
}

/**
 * The host books a weekly series for a known client. Taken times are skipped
 * and reported, not fatal, so one clash never blocks a term of classes.
 */
export function makeHostBookingSeries({
  pages,
  services,
  clients,
  serviceSlots,
  lifecycle,
  ids,
}: HostDependencies) {
  async function context(ownerId: string, serviceId: string) {
    const page = await requireOwnPage(pages, ownerId)
    const service = await requireOwnService(services, ownerId, serviceId)
    if (!service.active) {
      throw new NotFoundError('Booking service')
    }
    return { page, service }
  }

  async function plan(ownerId: string, data: PreviewBookingSeriesInput) {
    const { page, service } = await context(ownerId, data.serviceId)
    const rule = hostRule(data.overrideAvailability)
    const occurrences = await planSeries({
      serviceSlots,
      page,
      service,
      firstStart: new Date(data.startsAt),
      repeat: data.repeat,
      maxSessions: MAX_SERIES_SESSIONS.host,
      first: rule,
      later: rule,
    })
    return { page, service, occurrences }
  }

  async function preview(
    ownerId: string,
    input: PreviewBookingSeriesInput,
  ): Promise<SeriesPreviewView> {
    const data = previewBookingSeriesSchema.parse(input)
    return toPreview((await plan(ownerId, data)).occurrences)
  }

  async function create(
    ownerId: string,
    input: CreateBookingSeriesInput,
    source: Exclude<BookingSource, 'public'> = 'host',
  ): Promise<BookingSeriesResult> {
    const data = createBookingSeriesSchema.parse(input)
    const { page, service, occurrences } = await plan(ownerId, data)
    const client = await clients.findById(asEntityId(data.clientId))
    if (!client || !client.isOwnedBy(page.ownerId)) {
      throw new NotFoundError('Client')
    }
    const open = occurrences.filter(item => item.open)
    if (open.length === 0) {
      throw new SlotTakenError()
    }
    const seriesId = ids.generate()
    const booked: BookingView[] = []
    const skipped = occurrences
      .filter(item => !item.open)
      .map(item => item.startsAt.toISOString())
    for (const item of open) {
      try {
        const booking = await lifecycle.open({
          page,
          service,
          client,
          startsAt: item.startsAt,
          source,
          requiresApproval: false,
          note: data.note,
          byClient: false,
          seriesId,
          notice: noticeModeOf(booked.length === 0 ? 0 : 1, open.length),
        })
        booked.push(toBookingView(booking, service, client))
      } catch (error) {
        if (!(error instanceof SlotTakenError)) {
          throw error
        }
        skipped.push(item.startsAt.toISOString())
      }
    }
    return { seriesId: seriesId as string, booked, skipped: skipped.sort() }
  }

  return { preview, create }
}

export type HostBookingSeries = ReturnType<typeof makeHostBookingSeries>

type PublicDependencies = {
  loader: PublicPageLoader
  serviceSlots: ServiceSlots
}

// The first session follows every public rule; later ones may run past the
// booking horizon, since the client picked only the first.
export const CLIENT_SERIES_RULES = {
  first: {},
  later: { ignoreHorizon: true },
} as const

export function makePreviewPublicSeries({
  loader,
  serviceSlots,
}: PublicDependencies) {
  return async function previewPublicSeries(
    slug: string,
    input: PublicSeriesPreviewInput,
  ): Promise<SeriesPreviewView> {
    const data = publicSeriesPreviewSchema.parse(input)
    const page = await loader.page(slug)
    const service = await loader.service(page, data.serviceId)
    if (!service.allowRecurring) {
      throw new NotFoundError('Recurring booking')
    }
    const occurrences = await planSeries({
      serviceSlots,
      page,
      service,
      firstStart: new Date(data.startsAt),
      repeat: data.repeat,
      maxSessions: MAX_SERIES_SESSIONS.client,
      ...CLIENT_SERIES_RULES,
    })
    return toPreview(occurrences)
  }
}
