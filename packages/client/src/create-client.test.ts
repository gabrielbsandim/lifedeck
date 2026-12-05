import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api-error'
import { createApiClient } from '@/create-client'

type FetchArgs = { url: string; init: RequestInit }

function stubFetch(response: Response) {
  const calls: FetchArgs[] = []
  const fetchMock = vi.fn((url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} })
    return Promise.resolve(response)
  }) as unknown as typeof fetch
  return { fetchMock, calls }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('createApiClient', () => {
  it('unwraps the data envelope', async () => {
    const { fetchMock } = stubFetch(jsonResponse({ data: { id: 1 } }))
    const client = createApiClient({ fetch: fetchMock })
    await expect(client.request('/tasks/1')).resolves.toEqual({ id: 1 })
  })

  it('prepends the base URL and sets default headers', async () => {
    const { fetchMock, calls } = stubFetch(jsonResponse({ data: null }))
    const client = createApiClient({
      fetch: fetchMock,
      baseUrl: 'https://api.test/api/v1',
    })
    await client.request('/sessions/me')
    expect(calls[0]?.url).toBe('https://api.test/api/v1/sessions/me')
    expect(calls[0]?.init.headers).toMatchObject({
      'content-type': 'application/json',
    })
  })

  it('adds credentials, locale, and bearer token when configured', async () => {
    const { fetchMock, calls } = stubFetch(jsonResponse({ data: null }))
    const client = createApiClient({
      fetch: fetchMock,
      credentials: 'include',
      getLocale: () => 'pt-BR',
      getToken: () => 'jwt-123',
    })
    await client.request('/x')
    expect(calls[0]?.init.credentials).toBe('include')
    expect(calls[0]?.init.headers).toMatchObject({
      'accept-language': 'pt-BR',
      authorization: 'Bearer jwt-123',
    })
  })

  it('omits optional headers and awaits an async token getter', async () => {
    const { fetchMock, calls } = stubFetch(jsonResponse({ data: null }))
    const client = createApiClient({
      fetch: fetchMock,
      getLocale: () => undefined,
      getToken: () => Promise.resolve(null),
    })
    await client.request('/x')
    const headers = calls[0]?.init.headers as Record<string, string>
    expect(headers.authorization).toBeUndefined()
    expect(headers['accept-language']).toBeUndefined()
    expect(calls[0]?.init.credentials).toBeUndefined()
  })

  it('lets caller headers override defaults', async () => {
    const { fetchMock, calls } = stubFetch(jsonResponse({ data: null }))
    const client = createApiClient({ fetch: fetchMock })
    await client.request('/x', { headers: { 'content-type': 'text/plain' } })
    expect(calls[0]?.init.headers).toMatchObject({
      'content-type': 'text/plain',
    })
  })

  it('falls back to the global fetch when none is injected', async () => {
    const original = globalThis.fetch
    const spy = vi.fn(() => Promise.resolve(jsonResponse({ data: 'global' })))
    globalThis.fetch = spy as unknown as typeof fetch
    try {
      const client = createApiClient()
      await expect(client.request('/x')).resolves.toBe('global')
      expect(spy).toHaveBeenCalledOnce()
    } finally {
      globalThis.fetch = original
    }
  })

  it('lets FormData set its own multipart content-type', async () => {
    const { fetchMock, calls } = stubFetch(jsonResponse({ data: null }))
    const client = createApiClient({ fetch: fetchMock })
    const body = new FormData()
    body.append('audio', new Blob(['x']), 'note.m4a')
    await client.request('/assistant/chat', { method: 'POST', body })
    const headers = calls[0]?.init.headers as Record<string, string>
    expect(headers['content-type']).toBeUndefined()
  })

  it('returns a normalized page', async () => {
    const { fetchMock } = stubFetch(
      jsonResponse({ data: [{ id: 1 }], nextCursor: 'abc' }),
    )
    const client = createApiClient({ fetch: fetchMock })
    await expect(client.requestPage('/tasks')).resolves.toEqual({
      items: [{ id: 1 }],
      nextCursor: 'abc',
    })
  })

  it('throws an ApiError with the server code and message', async () => {
    const { fetchMock } = stubFetch(
      jsonResponse({ error: { code: 'FORBIDDEN', message: 'Nope' } }, 403),
    )
    const client = createApiClient({ fetch: fetchMock })
    await expect(client.request('/x')).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Nope',
    })
  })

  it('falls back to defaults when the error body is missing', async () => {
    const { fetchMock } = stubFetch(new Response('', { status: 500 }))
    const client = createApiClient({ fetch: fetchMock })
    const error = await client.request('/x').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 500, code: 'UNKNOWN' })
  })
})

describe('requestWithProgress', () => {
  function eventResponse(text: string): Response {
    return new Response(text, {
      headers: { 'content-type': 'text/event-stream; charset=utf-8' },
    })
  }

  it('reports each step and resolves with the final data', async () => {
    const { fetchMock, calls } = stubFetch(
      eventResponse(
        'event: progress\ndata: {"tool":"getToday","kind":"read"}\n\n' +
          'event: result\ndata: {"status":200,"body":{"data":{"text":"oi"}}}\n\n',
      ),
    )
    const client = createApiClient({ fetch: fetchMock })
    const steps: unknown[] = []

    const reply = await client.requestWithProgress(
      '/assistant/chat',
      { method: 'POST', body: '{}' },
      step => steps.push(step),
    )

    expect(reply).toEqual({ text: 'oi' })
    expect(steps).toEqual([{ tool: 'getToday', kind: 'read' }])
    expect(calls[0]?.init.headers).toMatchObject({
      accept: 'text/event-stream',
    })
  })

  it('throws the same ApiError a plain request would', async () => {
    const { fetchMock } = stubFetch(
      eventResponse(
        'event: result\ndata: {"status":429,"body":{"error":{"code":"QUOTA_EXCEEDED","message":"Limit."}}}\n\n',
      ),
    )
    const client = createApiClient({ fetch: fetchMock })

    await expect(
      client.requestWithProgress('/assistant/chat', {}, () => {}),
    ).rejects.toMatchObject({ status: 429, code: 'QUOTA_EXCEEDED' })
  })

  it('reads an answer that has no body stream as plain JSON', async () => {
    const bare = { ok: true, status: 200, json: async () => ({ data: 7 }) }
    const client = createApiClient({
      fetch: (() => Promise.resolve(bare)) as unknown as typeof fetch,
    })

    await expect(
      client.requestWithProgress('/assistant/chat', {}, () => {}),
    ).resolves.toBe(7)
  })

  it('fails when the stream closes before a result', async () => {
    const { fetchMock } = stubFetch(
      eventResponse('event: progress\ndata: {"tool":"getToday"}\n\n'),
    )
    const client = createApiClient({ fetch: fetchMock })

    await expect(
      client.requestWithProgress('/assistant/chat', {}, () => {}),
    ).rejects.toBeInstanceOf(ApiError)
  })

  it('reads a plain JSON answer, which is what a refusal before the turn is', async () => {
    const { fetchMock } = stubFetch(
      jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'No.' } }, 401),
    )
    const client = createApiClient({ fetch: fetchMock })

    await expect(
      client.requestWithProgress('/assistant/chat', {}, () => {}),
    ).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' })

    const ok = createApiClient({
      fetch: stubFetch(jsonResponse({ data: { text: 'oi' } })).fetchMock,
    })
    await expect(
      ok.requestWithProgress('/assistant/chat', {}, () => {}),
    ).resolves.toEqual({ text: 'oi' })
  })
})
