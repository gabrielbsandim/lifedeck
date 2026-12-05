import { after, NextResponse } from 'next/server'
import {
  verifyWhatsAppSignature,
  type ParsedWhatsappMessage,
} from '@lifedeck/infrastructure'
import { getContainer } from '@/server/container'
import { isFeatureEnabled } from '@/server/api/features'
import { log } from '@/server/api/logger'
import { checkWhatsappRateLimit } from '@/server/api/rate-limit'
import { handleError } from '@/server/api/respond'
import {
  isRedisConfigured,
  markMessageProcessed,
  releaseMessageClaim,
} from '@/server/api/whatsapp-dedup'

type InboundMessage = Parameters<
  ReturnType<typeof getContainer>['handleInboundWhatsApp']
>[0]

export type InboundSource = {
  // Names the transport in the log lines.
  label: string
  signatureHeader: string
  secret: () => string | undefined
  parse: (payload: unknown) => ParsedWhatsappMessage[]
}

function toAssistantMessage(message: ParsedWhatsappMessage): InboundMessage {
  const { from } = message
  switch (message.kind) {
    case 'text':
      return { from, kind: 'text', text: message.text }
    case 'button':
      return {
        from,
        kind: 'button',
        buttonId: message.buttonId,
        text: message.text,
      }
    default:
      return { from, kind: message.kind, mediaId: message.mediaId }
  }
}

// Claim, then confirm: the claim makes concurrent retries dedupe, and it is
// released when the turn fails so a retry can run instead of the reply being lost.
async function handleOne(message: ParsedWhatsappMessage, label: string) {
  let claimed = false
  try {
    claimed = await markMessageProcessed(message.messageId)
    if (!claimed) {
      return
    }
    const allowed = await checkWhatsappRateLimit(`whatsapp:${message.from}`)
    if (!allowed.ok) {
      return
    }
    await getContainer().handleInboundWhatsApp(toAssistantMessage(message))
  } catch (error) {
    if (claimed) {
      await releaseMessageClaim(message.messageId)
    }
    log('error', `${label} inbound failed`, { error: String(error) })
  }
}

export async function receiveWhatsapp(
  request: Request,
  source: InboundSource,
): Promise<Response> {
  try {
    if (!isFeatureEnabled('whatsapp')) {
      return new NextResponse(null, { status: 404 })
    }
    const rawBody = await request.text()
    const signature = request.headers.get(source.signatureHeader)
    if (!verifyWhatsAppSignature(rawBody, signature, source.secret() ?? '')) {
      return new NextResponse(null, { status: 401 })
    }
    // Fails closed: dedup, the per-sender throttle and the credit meter all
    // ride on Redis. Without it the provider is acknowledged and nothing runs.
    if (!isRedisConfigured()) {
      log('error', `${source.label} inbound skipped: Upstash is not configured`)
      return new NextResponse(null, { status: 200 })
    }
    const messages = source.parse(JSON.parse(rawBody))
    // Acknowledged first: a slow turn must never answer non-200, which would
    // start a retry storm at the provider.
    after(async () => {
      for (const message of messages) {
        await handleOne(message, source.label)
      }
    })
    return new NextResponse(null, { status: 200 })
  } catch (error) {
    return handleError(error)
  }
}
