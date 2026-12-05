import { NextResponse } from 'next/server'
import * as Sentry from '@sentry/nextjs'
import { ZodError } from 'zod'
import { DomainError } from '@lifedeck/domain'
import { ApplicationError } from '@lifedeck/application'
import { log } from '@/server/api/logger'
import { currentRequestId } from '@/server/api/request-context'

export type ApiErrorBody = {
  error: {
    code: string
    message: string
    details?: unknown
  }
}

export function ok<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ data }, { status })
}

// Session-issuing endpoints return the signed token alongside the payload so
// native clients (no cookie jar) can persist it and send it as a Bearer header.
// The web ignores the sibling `token` and keeps reading the httpOnly cookie.
export function okSession<T>(
  data: T,
  token: string,
  status = 200,
): NextResponse {
  return NextResponse.json({ data, token }, { status })
}

export function okPage<T>(
  page: { items: T[]; nextCursor: string | null },
  status = 200,
): NextResponse {
  return NextResponse.json(
    { data: page.items, nextCursor: page.nextCursor },
    { status },
  )
}

export function fail(
  code: string,
  message: string,
  status: number,
  details?: unknown,
  init?: { headers?: HeadersInit },
): NextResponse<ApiErrorBody> {
  return NextResponse.json(
    { error: { code, message, details } },
    { status, headers: init?.headers },
  )
}

// The request body is not JSON at all, which is the caller's mistake and not
// a server fault. Raised by readJson so a parser failure deeper in the stack
// (a provider answering with HTML) still surfaces as a 500.
export class MalformedJsonError extends ApplicationError {
  readonly code = 'MALFORMED_JSON'

  constructor() {
    super('The request body is not valid JSON.')
  }
}

// Typed like request.json() on purpose: the use cases parse their own input.
export async function readJson(request: Request): ReturnType<Request['json']> {
  try {
    return await request.json()
  } catch {
    throw new MalformedJsonError()
  }
}

// One row per error code. A code missing here is a server fault by default,
// so a new error type cannot leak as a 4xx without a decision.
const STATUS_BY_CODE: Record<string, number> = {
  MALFORMED_JSON: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  REGISTRATION_REQUIRED: 403,
  NOT_FOUND: 404,
  SLOT_TAKEN: 409,
  VALIDATION_ERROR: 422,
  UNSUPPORTED_ACCOUNT: 422,
  QUOTA_EXCEEDED: 429,
  MODEL_RATE_LIMITED: 429,
  MODEL_OUTPUT_INVALID: 502,
  MEDIA_UNAVAILABLE: 503,
}

function knownFailure(error: unknown): NextResponse<ApiErrorBody> | null {
  if (!(error instanceof ApplicationError || error instanceof DomainError)) {
    return null
  }
  const status = STATUS_BY_CODE[error.code]
  if (status === undefined) {
    return null
  }
  const details = error instanceof ApplicationError ? error.details : undefined
  return fail(error.code, error.message, status, details)
}

export function handleError(error: unknown): NextResponse<ApiErrorBody> {
  if (error instanceof ZodError) {
    return fail('VALIDATION_ERROR', 'Invalid request payload.', 422, {
      issues: error.issues,
    })
  }
  const known = knownFailure(error)
  if (known) {
    return known
  }
  const requestId = currentRequestId()
  Sentry.captureException(
    error,
    requestId ? { tags: { request_id: requestId } } : undefined,
  )
  log('error', 'Unhandled API error', {
    error: error instanceof Error ? error.message : String(error),
  })
  return fail('INTERNAL_ERROR', 'Something went wrong.', 500)
}
