import { createHash } from 'node:crypto'

export type BookingLinkSecrets = { link?: string; auth?: string }

// A dedicated secret lets the manage links be rotated on their own; until one
// is set, a key derived from AUTH_SECRET keeps the two purposes apart.
export function bookingLinkSecret(secrets: BookingLinkSecrets): string {
  const explicit = secrets.link?.trim()
  if (explicit) {
    return explicit
  }
  const auth = secrets.auth?.trim()
  if (!auth) {
    throw new Error('BOOKING_LINK_SECRET or AUTH_SECRET must be configured.')
  }
  return createHash('sha256').update(`booking-link:${auth}`).digest('hex')
}
