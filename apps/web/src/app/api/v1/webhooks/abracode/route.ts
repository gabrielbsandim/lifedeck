import { parseAbracodeInbound } from '@lifedeck/infrastructure'
import { withRequestId } from '@/server/api/request-context'
import { receiveWhatsapp } from '@/server/api/whatsapp-inbound'
import { appConfig } from '@/server/config'

// Inbound when WhatsApp goes through the Abracode gateway: no hub.challenge
// handshake, an HMAC-SHA256 of the raw body in `X-Abracode-Signature`.
// The assistant runs in after(), so the function needs room past the 200.
export const maxDuration = 60

export const POST = withRequestId((request: Request) =>
  receiveWhatsapp(request, {
    label: 'abracode',
    signatureHeader: 'x-abracode-signature',
    secret: () => appConfig().whatsapp.abracodeWebhookSecret,
    parse: parseAbracodeInbound,
  }),
)
