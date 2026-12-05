import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { clipInboundText } from '@/messaging/turn-limits'

export type ParsedWhatsappMessage = { from: string; messageId: string } & (
  | { kind: 'text'; text: string }
  | { kind: 'audio'; mediaId: string }
  | { kind: 'image'; mediaId: string }
  // A tapped quick-reply button: `buttonId` is the id we set when sending, and
  // `text` is the visible title the user chose.
  | { kind: 'button'; buttonId: string; text: string }
)

export function verifyWhatsAppSignature(
  rawBody: string,
  header: string | null,
  appSecret: string,
): boolean {
  if (!appSecret || !header || !header.startsWith('sha256=')) {
    return false
  }
  const provided = header.slice('sha256='.length)
  const expected = createHmac('sha256', appSecret).update(rawBody).digest('hex')
  const a = Buffer.from(expected)
  const b = Buffer.from(provided)
  return a.length === b.length && timingSafeEqual(a, b)
}

const optionalText = z.string().optional()

const messageSchema = z.object({
  from: z.string().min(1),
  id: z.string().min(1),
  type: optionalText,
  text: z.object({ body: optionalText }).optional(),
  audio: z.object({ id: optionalText }).optional(),
  image: z.object({ id: optionalText }).optional(),
  interactive: z
    .object({
      type: optionalText,
      button_reply: z
        .object({ id: optionalText, title: optionalText })
        .optional(),
    })
    .optional(),
})

const payloadSchema = z.object({
  entry: z
    .array(
      z.object({
        changes: z
          .array(
            z.object({
              value: z
                .object({ messages: z.array(z.unknown()).optional() })
                .optional(),
            }),
          )
          .optional(),
      }),
    )
    .optional(),
})

type WhatsappMessage = z.infer<typeof messageSchema>

function parseMessage(message: WhatsappMessage): ParsedWhatsappMessage | null {
  const from = message.from
  const messageId = message.id
  if (message.type === 'text' && message.text?.body) {
    const text = clipInboundText(message.text.body)
    return { from, messageId, kind: 'text', text }
  }
  if (message.type === 'audio' && message.audio?.id) {
    return { from, messageId, kind: 'audio', mediaId: message.audio.id }
  }
  if (message.type === 'image' && message.image?.id) {
    return { from, messageId, kind: 'image', mediaId: message.image.id }
  }
  const reply = message.interactive?.button_reply
  if (message.type === 'interactive' && reply?.id) {
    return {
      from,
      messageId,
      kind: 'button',
      buttonId: reply.id,
      text: reply.title ?? '',
    }
  }
  return null
}

export function parseInboundMessages(
  payload: unknown,
): ParsedWhatsappMessage[] {
  // The signature proves who sent the body, not that it has the shape we read.
  const envelope = payloadSchema.safeParse(payload)
  if (!envelope.success) {
    return []
  }
  return (envelope.data.entry ?? [])
    .flatMap(entry => entry.changes ?? [])
    .flatMap(change => change.value?.messages ?? [])
    .map(raw => messageSchema.safeParse(raw))
    .flatMap(result => (result.success ? [parseMessage(result.data)] : []))
    .filter(message => message !== null)
}
