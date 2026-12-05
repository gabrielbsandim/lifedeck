import { NextResponse, type NextRequest } from 'next/server'
import {
  allowsCrossOrigin,
  corsHeaders,
  isPublicApiPath,
} from '@/server/api/cors'
import { REQUEST_ID_HEADER, newRequestId } from '@/server/api/request-id'

const isDev = process.env.NODE_ENV !== 'production'

function generateNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString('base64')
}

function buildCsp(nonce: string): string {
  const scriptSrc = isDev
    ? `'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval'`
    : `'self' 'nonce-${nonce}' 'strict-dynamic'`
  return [
    "default-src 'self'",
    "base-uri 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    isDev
      ? "connect-src 'self' ws: https://*.sentry.io"
      : "connect-src 'self' https://*.sentry.io",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ].join('; ')
}

export function proxy(request: NextRequest): NextResponse {
  const requestId = newRequestId()
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set(REQUEST_ID_HEADER, requestId)

  const { pathname } = request.nextUrl
  const crossOrigin = allowsCrossOrigin(pathname)
  if (crossOrigin && request.method === 'OPTIONS') {
    return new NextResponse(null, { status: 204, headers: corsHeaders() })
  }
  if (isPublicApiPath(pathname)) {
    const response = NextResponse.next({ request: { headers: requestHeaders } })
    const headers = crossOrigin ? corsHeaders() : {}
    for (const [key, value] of Object.entries(headers)) {
      response.headers.set(key, value)
    }
    response.headers.set(REQUEST_ID_HEADER, requestId)
    return response
  }

  const nonce = generateNonce()
  const csp = buildCsp(nonce)

  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('content-security-policy', csp)

  const response = NextResponse.next({ request: { headers: requestHeaders } })
  response.headers.set('content-security-policy', csp)
  response.headers.set(REQUEST_ID_HEADER, requestId)
  return response
}

export const config = {
  matcher: [
    {
      source:
        '/((?!_next/static|_next/image|favicon.ico|scalar/|sw.js|swe-worker).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
}
