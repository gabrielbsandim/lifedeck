import type { Entitlement } from '@lifedeck/domain'

// Tools that require a plan entitlement to be exposed to the model. A tool not
// listed here is part of the baseline WhatsApp assistant and always available.
export const TOOL_ENTITLEMENTS: Record<string, Entitlement> = {
  // Smart scheduling ("find me time") is Premium-only.
  findTime: 'smartScheduling',
  findClient: 'booking',
  addClient: 'booking',
  listBookingSlots: 'booking',
  bookForClient: 'booking',
  bookSeriesForClient: 'booking',
  listMyBookings: 'booking',
  cancelBooking: 'booking',
  rescheduleBooking: 'booking',
  shareBookingLink: 'booking',
}

export const BOOKING_TOOLS = Object.keys(TOOL_ENTITLEMENTS).filter(
  name => TOOL_ENTITLEMENTS[name] === 'booking',
)

// Drops any tool whose required entitlement the user's plan does not grant, so
// gating happens here rather than relying on the model to avoid a tool. The
// requirements map is injectable so it can be exercised in isolation.
export function gateTools<T extends Record<string, unknown>>(
  tools: T,
  entitlements: Entitlement[],
  requirements: Record<string, Entitlement> = TOOL_ENTITLEMENTS,
  disabled: readonly Entitlement[] = [],
): Partial<T> {
  const off = new Set(disabled)
  const granted = new Set(entitlements.filter(name => !off.has(name)))
  return Object.fromEntries(
    Object.entries(tools).filter(([name]) => {
      const required = requirements[name]
      return !required || granted.has(required)
    }),
  ) as Partial<T>
}
