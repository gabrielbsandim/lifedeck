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
