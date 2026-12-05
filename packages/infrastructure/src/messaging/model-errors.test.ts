import { describe, expect, it } from 'vitest'
import { APICallError, RetryError } from 'ai'
import { ModelRateLimitedError } from '@lifedeck/application'
import { withModelErrors } from '@/messaging/model-errors'

function apiError(statusCode: number): APICallError {
  return new APICallError({
    message: `status ${statusCode}`,
    url: 'https://provider.test',
    requestBodyValues: {},
    statusCode,
  })
}

async function failure(error: unknown): Promise<unknown> {
  return withModelErrors(() => Promise.reject(error)).catch((e: unknown) => e)
}

describe('withModelErrors', () => {
  it('returns the result of a call that succeeds', async () => {
    await expect(withModelErrors(async () => 'ok')).resolves.toBe('ok')
  })

  it('turns a 429 from the provider into a rate limit error that keeps the cause', async () => {
    const cause = apiError(429)

    const error = await failure(cause)

    expect(error).toBeInstanceOf(ModelRateLimitedError)
    expect((error as Error).cause).toBe(cause)
  })

  it('sees the 429 behind exhausted retries', async () => {
    const retries = new RetryError({
      message: 'gave up',
      reason: 'maxRetriesExceeded',
      errors: [apiError(500), apiError(429)],
    })

    expect(await failure(retries)).toBeInstanceOf(ModelRateLimitedError)
  })

  it.each([
    ['another provider status', apiError(500)],
    [
      'retries that ended on another status',
      new RetryError({
        message: 'gave up',
        reason: 'maxRetriesExceeded',
        errors: [apiError(429), apiError(503)],
      }),
    ],
    [
      'an error that only mentions 429 in its text',
      new Error('429 Too Many Requests'),
    ],
  ])('passes %s through untouched', async (_, original) => {
    expect(await failure(original)).toBe(original)
  })
})
