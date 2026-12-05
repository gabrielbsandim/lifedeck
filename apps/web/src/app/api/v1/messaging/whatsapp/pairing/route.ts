import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { tooManyRequests } from '@/server/api/auth-guard'
import { checkPairingRateLimit } from '@/server/api/rate-limit'
import {
  pairingDeepLink,
  pairingRequestSchema,
  whatsappBotNumber,
} from '@/server/api/pairing-link'
import { route } from '@/server/api/route'

export function POST(request: Request) {
  return route(
    request,
    { feature: 'whatsapp', auth: 'session' },
    async userId => {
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
    },
  )
}

// Polled by the connect card so it can confirm on its own once the user sends
// the code from WhatsApp, without asking them to reload.
export function GET(request: Request) {
  return route(
    request,
    { feature: 'whatsapp', auth: 'session' },
    async userId => {
      const status = await getContainer().getWhatsappChannel(userId)
      return ok({ ...status, waNumber: whatsappBotNumber() })
    },
  )
}
