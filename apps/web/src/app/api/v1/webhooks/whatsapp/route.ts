import { NextResponse } from 'next/server'
import { parseInboundMessages } from '@lifedeck/infrastructure'
import { isFeatureEnabled } from '@/server/api/features'
import { withRequestId } from '@/server/api/request-context'
import { receiveWhatsapp } from '@/server/api/whatsapp-inbound'
import { appConfig } from '@/server/config'

// The assistant runs in after(), once Meta has its 200 and will not retry, so
// the function needs room: a truncated turn drops the reply silently.
export const maxDuration = 60

export const GET = withRequestId(handleGet)
export const POST = withRequestId((request: Request) =>
  receiveWhatsapp(request, {
    label: 'whatsapp',
    signatureHeader: 'x-hub-signature-256',
    secret: () => appConfig().whatsapp.appSecret,
    parse: parseInboundMessages,
  }),
)

async function handleGet(request: Request) {
  if (!isFeatureEnabled('whatsapp')) {
    return new NextResponse(null, { status: 404 })
  }
  const url = new URL(request.url)
  const mode = url.searchParams.get('hub.mode')
  const token = url.searchParams.get('hub.verify_token')
  const challenge = url.searchParams.get('hub.challenge')
  const verifyToken = appConfig().whatsapp.verifyToken
  if (mode === 'subscribe' && verifyToken && token === verifyToken) {
    return new NextResponse(challenge ?? '', { status: 200 })
  }
  return new NextResponse(null, { status: 403 })
}
