import { z } from 'zod'
import { clipInboundText } from '@/messaging/turn-limits'
import type { ParsedWhatsappMessage } from '@/messaging/whatsapp-webhook'

// Abracode delivers a normalized envelope `{ type, data }` and signs the raw body
// with `X-Abracode-Signature: sha256=<hex HMAC-SHA256>`. The HMAC algorithm is
// identical to Meta's, so the route reuses `verifyWhatsAppSignature` with the
// Abracode webhook secret; only this inbound-message parser is provider-specific.

const reference = z
  .object({ id: z.string().optional(), title: z.string().optional() })
  .nullish()

const bodySchema = z.object({
  type: z.literal('message.received'),
  data: z.object({
    from: z.string().min(1),
    messageId: z.string().min(1),
    messageType: z.string().optional(),
    text: z.string().nullish(),
    media: reference,
    buttonReply: reference,
  }),
})

export function parseAbracodeInbound(
  payload: unknown,
): ParsedWhatsappMessage[] {
  const body = bodySchema.safeParse(payload)
  if (!body.success) {
    return []
  }
  const { from, messageId, messageType, text, media, buttonReply } =
    body.data.data
  if (messageType === 'text' && text) {
    return [{ from, messageId, kind: 'text', text: clipInboundText(text) }]
  }
  if (messageType === 'audio' && media?.id) {
    return [{ from, messageId, kind: 'audio', mediaId: media.id }]
  }
  if (messageType === 'image' && media?.id) {
    return [{ from, messageId, kind: 'image', mediaId: media.id }]
  }
  if (messageType === 'button' && buttonReply?.id) {
    return [
      {
        from,
        messageId,
        kind: 'button',
        buttonId: buttonReply.id,
        text: buttonReply.title ?? '',
      },
    ]
  }
  return []
}
