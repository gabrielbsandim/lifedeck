// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { log } from '@/server/api/logger'
import {
  currentRequestId,
  runWithRequestId,
  withRequestId,
} from '@/server/api/request-context'
import { REQUEST_ID_HEADER, newRequestId } from '@/server/api/request-id'

function requestWith(id?: string): Request {
  return new Request('https://lifedeck.test', {
    headers: id ? { [REQUEST_ID_HEADER]: id } : {},
  })
}

describe('request context', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('exposes the id across awaits inside the run', async () => {
    const seen = await runWithRequestId(requestWith('req-1'), async () => {
      await Promise.resolve()
      return currentRequestId()
    })

    expect(seen).toBe('req-1')
  })

  it('gives a handler outside route() the id, and its other arguments', async () => {
    const handler = withRequestId(
      async (_request: Request, context: { slug: string }) =>
        `${currentRequestId()}:${context.slug}`,
    )

    await expect(handler(requestWith('req-9'), { slug: 'ana' })).resolves.toBe(
      'req-9:ana',
    )
  })

  it('keeps concurrent requests apart', async () => {
    const read = (id: string) =>
      runWithRequestId(requestWith(id), async () => {
        await new Promise(resolve => setTimeout(resolve, 1))
        return currentRequestId()
      })

    await expect(Promise.all([read('a'), read('b')])).resolves.toEqual([
      'a',
      'b',
    ])
  })

  it('has no id outside a run or for a request the proxy did not see', () => {
    expect(currentRequestId()).toBeUndefined()
    expect(runWithRequestId(requestWith(), currentRequestId)).toBeUndefined()
  })

  it('stamps every log line written during the run', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})

    runWithRequestId(requestWith('req-2'), () => log('info', 'inside'))
    log('info', 'outside')

    const [inside, outside] = info.mock.calls.map(
      call => JSON.parse(call[0] as string) as Record<string, unknown>,
    )
    expect(inside).toMatchObject({ message: 'inside', requestId: 'req-2' })
    expect(outside).not.toHaveProperty('requestId')
  })

  it('mints a different id each time', () => {
    expect(newRequestId()).not.toBe(newRequestId())
  })
})
