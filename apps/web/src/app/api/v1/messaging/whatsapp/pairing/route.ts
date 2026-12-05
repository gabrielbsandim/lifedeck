import { getContainer } from '@/server/container'
import { fail, handleError, ok, readJson } from '@/server/api/respond'
import { tooManyRequests } from '@/server/api/auth-guard'
import { checkPairingRateLimit } from '@/server/api/rate-limit'
import { requireFeature } from '@/server/api/entitlement-guard'
import { getUserIdFromRequest } from '@/server/session/session'
import {
  pairingDeepLink,
  pairingRequestSchema,
  whatsappBotNumber,
} from '@/server/api/pairing-link'

export async function POST(request: Request) {
  try {
    const gate = requireFeature('whatsapp')
    if (gate) {
      return gate
    }
    const userId = await getUserIdFromRequest(request)
    if (!userId) {
      return fail('UNAUTHORIZED', 'No active session.', 401)
    }
    const limit = await checkPairingRateLimit(`pairing:${userId}`)
    if (!limit.ok) {
      return tooManyRequests(limit)
    }
    const { phone } = pairingRequestSchema.parse(await readJson(request))
    const result = await getContainer().startWhatsappPairing(userId, phone)
    if (result.status === 'pending') {
      return ok({
        ...result,
        deepLink: pairingDeepLink(result.code),
        waNumber: whatsappBotNumber(),
      })
    }
    return ok(result)
  } catch (error) {
    return handleError(error)
  }
}

// Polled by the connect card so it can confirm on its own once the user sends
// the code from WhatsApp, without asking them to reload.
export async function GET(request: Request) {
  try {
    const gate = requireFeature('whatsapp')
    if (gate) {
      return gate
    }
    const userId = await getUserIdFromRequest(request)
    if (!userId) {
      return fail('UNAUTHORIZED', 'No active session.', 401)
    }
    const status = await getContainer().getWhatsappChannel(userId)
    return ok({ ...status, waNumber: whatsappBotNumber() })
  } catch (error) {
    return handleError(error)
  }
}
