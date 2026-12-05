import { AsyncLocalStorage } from 'node:async_hooks'
import { REQUEST_ID_HEADER } from '@/server/api/request-id'

type RequestContext = { requestId: string }

const storage = new AsyncLocalStorage<RequestContext>()

// Everything run() awaits logs with the id the proxy gave this request.
export function runWithRequestId<T>(request: Request, run: () => T): T {
  const requestId = request.headers.get(REQUEST_ID_HEADER)
  if (!requestId) {
    return run()
  }
  return storage.run({ requestId }, run)
}

export function currentRequestId(): string | undefined {
  return storage.getStore()?.requestId
}

// For a handler that is not on route(): its log lines carry the request id too.
export function withRequestId<Q extends Request, A extends unknown[], R>(
  handler: (request: Q, ...rest: A) => R,
): (request: Q, ...rest: A) => R {
  return (request, ...rest) =>
    runWithRequestId(request, () => handler(request, ...rest))
}
