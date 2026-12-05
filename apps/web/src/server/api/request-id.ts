export const REQUEST_ID_HEADER = 'x-request-id'

// Always minted here and never taken from the caller, so an id found in a log
// line cannot have been chosen by whoever sent the request.
export function newRequestId(): string {
  return crypto.randomUUID()
}
