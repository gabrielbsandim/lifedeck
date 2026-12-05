import { APICallError, RetryError } from 'ai'
import { ModelRateLimitedError } from '@lifedeck/application'

const TOO_MANY_REQUESTS = 429

function isRateLimit(error: unknown): boolean {
  if (RetryError.isInstance(error)) {
    return isRateLimit(error.lastError)
  }
  return (
    APICallError.isInstance(error) && error.statusCode === TOO_MANY_REQUESTS
  )
}

// Translates the provider's rate limit into the application's own error at the
// adapter boundary; every other failure passes through untouched.
export async function withModelErrors<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (error) {
    if (isRateLimit(error)) {
      throw new ModelRateLimitedError({ cause: error })
    }
    throw error
  }
}
