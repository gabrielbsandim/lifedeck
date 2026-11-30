import {
  claimSingleUseCode,
  storeSingleUseCode,
} from '@/server/session/native-auth'

// A claim ticket lets the system browser, which has no app session, tell the
// Google callback which guest the app wants carried over. It is a random
// single-use value that maps to the guest id server side, never a token.
const TICKET_PREFIX = 'lifedeck/guest-claim/'
const TICKET_TTL_SECONDS = 600
const TICKET_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const GUEST_CLAIM_COOKIE = 'lifedeck_guest_claim'
export const GUEST_CLAIM_TTL_SECONDS = TICKET_TTL_SECONDS

export function isGuestClaimTicket(value: string | null): value is string {
  return value !== null && TICKET_PATTERN.test(value)
}

export function issueGuestClaimTicket(guestId: string): Promise<string | null> {
  return storeSingleUseCode(TICKET_PREFIX, guestId, TICKET_TTL_SECONDS)
}

export function redeemGuestClaimTicket(ticket: string): Promise<string | null> {
  return claimSingleUseCode(TICKET_PREFIX, ticket)
}

export function parseGuestClaimCookie(request: Request): string | null {
  const header = request.headers.get('cookie')
  if (!header) {
    return null
  }
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name === GUEST_CLAIM_COOKIE) {
      return decodeURIComponent(rest.join('='))
    }
  }
  return null
}
