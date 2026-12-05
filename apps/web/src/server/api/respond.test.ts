import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { ValidationError } from '@lifedeck/domain'
import {
  ApplicationError,
  ForbiddenError,
  InvalidIdentityTokenError,
  MediaUnderstandingUnavailableError,
  ModelOutputError,
  ModelRateLimitedError,
  NotFoundError,
  QuotaExceededError,
  RegistrationRequiredError,
  SlotTakenError,
  UnsupportedVideoAccountError,
} from '@lifedeck/application'
import {
  fail,
  handleError,
  MalformedJsonError,
  ok,
  okPage,
  okSession,
  readJson,
} from '@/server/api/respond'

describe('respond helpers', () => {
  it('wraps data with the given status', async () => {
    const response = ok({ id: 1 }, 201)
    expect(response.status).toBe(201)
    await expect(response.json()).resolves.toEqual({ data: { id: 1 } })
  })

  it('wraps data with a sibling session token', async () => {
    const response = okSession({ id: 1 }, 'jwt-token', 201)
    expect(response.status).toBe(201)
    await expect(response.json()).resolves.toEqual({
      data: { id: 1 },
      token: 'jwt-token',
    })
  })

  it('wraps a page with its items and next cursor', async () => {
    const response = okPage({ items: [{ id: 1 }], nextCursor: 'abc' })
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      data: [{ id: 1 }],
      nextCursor: 'abc',
    })
  })

  it('exposes a null next cursor on the final page', async () => {
    const response = okPage({ items: [], nextCursor: null })
    await expect(response.json()).resolves.toEqual({
      data: [],
      nextCursor: null,
    })
  })

  it('builds an error envelope', async () => {
    const response = fail('CODE', 'message', 400, { field: 'x' })
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({
      error: { code: 'CODE', message: 'message', details: { field: 'x' } },
    })
  })

  it('maps a ZodError to 422', async () => {
    const error = z.object({ a: z.string() }).safeParse({}).error
    const response = handleError(error)
    expect(response.status).toBe(422)
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    })
  })

  it.each([
    [new MalformedJsonError(), 400, 'MALFORMED_JSON'],
    [new InvalidIdentityTokenError(), 401, 'UNAUTHORIZED'],
    [new ForbiddenError('task'), 403, 'FORBIDDEN'],
    [new NotFoundError('Task'), 404, 'NOT_FOUND'],
    [new SlotTakenError(), 409, 'SLOT_TAKEN'],
    [new ValidationError('bad'), 422, 'VALIDATION_ERROR'],
    [new UnsupportedVideoAccountError(), 422, 'UNSUPPORTED_ACCOUNT'],
    [new RegistrationRequiredError(), 403, 'REGISTRATION_REQUIRED'],
    [new QuotaExceededError('weekly', 10, 10), 429, 'QUOTA_EXCEEDED'],
    [new ModelRateLimitedError(), 429, 'MODEL_RATE_LIMITED'],
    [new ModelOutputError(), 502, 'MODEL_OUTPUT_INVALID'],
    [new MediaUnderstandingUnavailableError('audio'), 503, 'MEDIA_UNAVAILABLE'],
  ])('maps %o to its status and code', async (error, status, code) => {
    const response = handleError(error)

    expect(response.status).toBe(status)
    expect((await response.json()).error).toMatchObject({
      code,
      message: error.message,
    })
  })

  it('carries the quota window in the details', async () => {
    const response = handleError(new QuotaExceededError('fiveHour', 5, 5))

    expect((await response.json()).error.details).toEqual({
      window: 'fiveHour',
      limit: 5,
      used: 5,
    })
  })

  it('treats an application error with an unmapped code as a server fault', () => {
    class Unmapped extends ApplicationError {
      readonly code = 'NOT_IN_THE_TABLE'
    }

    expect(handleError(new Unmapped('x')).status).toBe(500)
  })

  it('maps an unknown error to 500', () => {
    expect(handleError(new Error('boom')).status).toBe(500)
  })

  it('reads a JSON body', async () => {
    const request = new Request('https://lifedeck.test', {
      method: 'POST',
      body: '{"a":1}',
    })

    await expect(readJson(request)).resolves.toEqual({ a: 1 })
  })

  it('answers a body that is not JSON with 400 instead of a server fault', async () => {
    const request = new Request('https://lifedeck.test', {
      method: 'POST',
      body: '{not json',
    })

    const error = await readJson(request).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(MalformedJsonError)
    expect(handleError(error).status).toBe(400)
  })
})
