import { ValidationError } from '@/shared/domain-error'
import { guard } from '@/shared/guard'
import type { VideoProviderName } from '@/value-objects/video-provider'

export const BOOKING_LOCATION_KINDS = [
  'online-meet',
  'online-zoom',
  'online-teams',
  'online-link',
  'in-person',
  'phone',
] as const

export type BookingLocationKind = (typeof BOOKING_LOCATION_KINDS)[number]

export type BookingLocation =
  | { kind: 'online-meet' }
  | { kind: 'online-zoom' }
  | { kind: 'online-teams' }
  | { kind: 'online-link'; url: string }
  | { kind: 'in-person'; address: string }
  | { kind: 'phone' }

const MAX_URL_LENGTH = 500
const MAX_ADDRESS_LENGTH = 300

function validateUrl(raw: string): string {
  const url = guard.maxLength(
    guard.notEmpty(raw, 'Meeting link'),
    MAX_URL_LENGTH,
    'Meeting link',
  )
  if (!/^https?:\/\/[^\s]+$/i.test(url)) {
    throw new ValidationError('Meeting link must be an http(s) URL.')
  }
  return url
}

export function validateBookingLocation(input: {
  kind: string
  url?: string | null
  address?: string | null
}): BookingLocation {
  const kind = guard.oneOf(input.kind, BOOKING_LOCATION_KINDS, 'Location')
  switch (kind) {
    case 'online-link':
      return { kind, url: validateUrl(input.url ?? '') }
    case 'in-person':
      return {
        kind,
        address: guard.maxLength(
          guard.notEmpty(input.address ?? '', 'Address'),
          MAX_ADDRESS_LENGTH,
          'Address',
        ),
      }
    case 'online-meet':
    case 'online-zoom':
    case 'online-teams':
    case 'phone':
      return { kind }
  }
}

const VIDEO_PROVIDER_OF_KIND = {
  'online-zoom': 'zoom',
  'online-teams': 'teams',
} as const satisfies Partial<Record<BookingLocationKind, VideoProviderName>>

// The kinds whose call comes from a connected video account, not from the
// calendar (Meet) and not typed in by the host (a fixed link).
export function videoProviderOf(
  kind: BookingLocationKind,
): VideoProviderName | null {
  return Object.hasOwn(VIDEO_PROVIDER_OF_KIND, kind)
    ? VIDEO_PROVIDER_OF_KIND[kind as keyof typeof VIDEO_PROVIDER_OF_KIND]
    : null
}
