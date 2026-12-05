import { revalidateTag } from 'next/cache'
import { getContainer } from '@/server/container'
import { handleError } from '@/server/api/respond'
import { route } from '@/server/api/route'
import { requireFeature } from '@/server/api/entitlement-guard'
import type { BookingContainer } from '@/server/booking-container'

// Every cached public page carries this tag, so any host edit shows at once.
export const BOOKING_PUBLIC_TAG = 'booking-public'

type Run = (booking: BookingContainer) => Promise<Response>
type HostRun = (booking: BookingContainer, userId: string) => Promise<Response>

export async function publicBookingRoute(run: Run): Promise<Response> {
  try {
    const gate = requireFeature('booking')
    if (gate) {
      return gate
    }
    return await run(getContainer().booking)
  } catch (error) {
    return handleError(error)
  }
}

export function hostBookingRoute(
  request: Request,
  scope: 'booking:read' | 'booking:write',
  run: HostRun,
): Promise<Response> {
  return route(
    request,
    { feature: 'booking', auth: scope, entitlement: 'booking' },
    async userId => {
      const response = await run(getContainer().booking, userId)
      if (scope === 'booking:write') {
        revalidateTag(BOOKING_PUBLIC_TAG, { expire: 0 })
      }
      return response
    },
  )
}

// Action endpoints (cancel, confirm) accept an empty body as "no fields".
export async function readOptionalJson(request: Request): Promise<unknown> {
  const text = await request.text()
  return text.trim() === '' ? {} : JSON.parse(text)
}

export function searchQuery(request: Request): Record<string, string> {
  return Object.fromEntries(new URL(request.url).searchParams)
}
