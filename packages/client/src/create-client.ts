import { ApiError } from '@/api-error'
import { readEvents } from '@/event-stream'

export type ApiPage<T> = { items: T[]; nextCursor: string | null }

export type ApiClientConfig = {
  // Prepended to every request path. '' on the web (paths are already absolute
  // API routes); the full '<host>/api/v1' base on native clients.
  baseUrl?: string
  // Cookie mode for the browser. Native clients omit this and authenticate with
  // a Bearer token instead (see getToken).
  credentials?: RequestCredentials
  // Returns the Accept-Language value, or undefined to omit the header.
  getLocale?: () => string | undefined
  // Returns a session token sent as `Authorization: Bearer`, or null to omit it.
  getToken?: () =>
    | string
    | null
    | undefined
    | Promise<string | null | undefined>
  // The fetch implementation. Defaults to the global fetch.
  fetch?: typeof fetch
}

export type ApiClient = {
  request: <T>(path: string, init?: RequestInit) => Promise<T>
  requestPage: <T>(path: string, init?: RequestInit) => Promise<ApiPage<T>>
  // For a slow call that reports what it is doing: asks for an event stream,
  // hands each step to `onProgress` and resolves with the same data `request`
  // would. A server that answers in plain JSON is read as `request` reads it.
  requestWithProgress: <T, P = unknown>(
    path: string,
    init: RequestInit,
    onProgress: (step: P) => void,
  ) => Promise<T>
}

type ApiSuccess<T> = { data: T }
type ApiPageSuccess<T> = { data: T[]; nextCursor: string | null }
type ApiFailure = { error: { code: string; message: string } }
type ApiBody = ApiSuccess<unknown> | ApiPageSuccess<unknown> | ApiFailure | null
type StreamResult = { status: number; body: ApiBody }

function unwrap(
  status: number,
  body: ApiBody,
): ApiSuccess<unknown> | ApiPageSuccess<unknown> {
  if (status >= 200 && status < 300) {
    return body as ApiSuccess<unknown> | ApiPageSuccess<unknown>
  }
  const failure = body as ApiFailure | null
  throw new ApiError(
    status,
    failure?.error?.code ?? 'UNKNOWN',
    failure?.error?.message ?? 'Request failed.',
  )
}

function isEventStream(response: Response): boolean {
  if (!response.body) {
    return false
  }
  return (response.headers.get('content-type') ?? '').includes(
    'text/event-stream',
  )
}

// Builds an API client bound to a transport. The web injects cookie mode + the
// browser language; native injects a base URL, the device locale, and a token
// getter. The request/response envelope is identical across both.
export function createApiClient(config: ApiClientConfig = {}): ApiClient {
  const baseUrl = config.baseUrl ?? ''

  async function send(path: string, init: RequestInit): Promise<Response> {
    const { headers, ...rest } = init
    const language = config.getLocale?.()
    const token = config.getToken ? await config.getToken() : null
    const url = `${baseUrl}${path}`
    // FormData sets its own multipart content-type (with the boundary); forcing
    // application/json here would corrupt the upload, so let the platform own it.
    const isForm =
      typeof FormData !== 'undefined' && init.body instanceof FormData
    const requestInit: RequestInit = {
      ...(config.credentials ? { credentials: config.credentials } : {}),
      headers: {
        ...(isForm ? {} : { 'content-type': 'application/json' }),
        ...(language ? { 'accept-language': language } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      ...rest,
    }

    // Resolve fetch lazily: an injected fetch wins, otherwise call the global
    // as a method of globalThis (late binding keeps test stubs working and
    // avoids "Illegal invocation" from a detached browser fetch).
    return config.fetch
      ? config.fetch(url, requestInit)
      : globalThis.fetch(url, requestInit)
  }

  async function readJsonBody(
    response: Response,
  ): Promise<ApiSuccess<unknown> | ApiPageSuccess<unknown>> {
    const body = (await response.json().catch(() => null)) as ApiBody
    if (!response.ok) {
      return unwrap(response.status, body ?? null)
    }
    return body as ApiSuccess<unknown> | ApiPageSuccess<unknown>
  }

  async function apiFetch(
    path: string,
    init: RequestInit,
  ): Promise<ApiSuccess<unknown> | ApiPageSuccess<unknown>> {
    return readJsonBody(await send(path, init))
  }

  async function streamed<P>(
    response: Response,
    onProgress: (step: P) => void,
  ): Promise<ApiSuccess<unknown> | ApiPageSuccess<unknown>> {
    let result: StreamResult | null = null
    await readEvents(response.body as ReadableStream<Uint8Array>, event => {
      if (event.event === 'result') {
        result = event.data as StreamResult
        return
      }
      onProgress(event.data as P)
    })
    const final = result as StreamResult | null
    if (!final) {
      throw new ApiError(502, 'STREAM_ENDED', 'The answer was cut short.')
    }
    return unwrap(final.status, final.body)
  }

  return {
    async request<T>(path: string, init: RequestInit = {}): Promise<T> {
      const body = await apiFetch(path, init)
      return (body as ApiSuccess<T>).data
    },
    async requestPage<T>(
      path: string,
      init: RequestInit = {},
    ): Promise<ApiPage<T>> {
      const body = (await apiFetch(path, init)) as ApiPageSuccess<T>
      return { items: body.data, nextCursor: body.nextCursor }
    },
    async requestWithProgress<T, P = unknown>(
      path: string,
      init: RequestInit,
      onProgress: (step: P) => void,
    ): Promise<T> {
      const response = await send(path, {
        ...init,
        headers: { ...init.headers, accept: 'text/event-stream' },
      })
      const body = isEventStream(response)
        ? await streamed(response, onProgress)
        : await readJsonBody(response)
      return (body as ApiSuccess<T>).data
    },
  }
}
