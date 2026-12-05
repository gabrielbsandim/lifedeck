// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'

const container = { checkHealth: vi.fn(), enqueueReminderBackfill: vi.fn() }
const isAuthorizedCron = vi.fn()
const warmDb = vi.fn()
const enforcePublicRateLimit = vi.fn()
const log = vi.fn()

vi.mock('@/server/container', () => ({ getContainer: () => container }))
vi.mock('@/server/api/openapi', () => ({
  openApiDocument: { openapi: '3.1.0' },
}))
vi.mock('@/server/api/cron-guard', () => ({
  isAuthorizedCron: (request: Request) => isAuthorizedCron(request),
}))
vi.mock('@/server/db/warm-db', () => ({ warmDb: () => warmDb() }))
vi.mock('@/server/api/public-guard', () => ({
  enforcePublicRateLimit: (request: Request, action: string) =>
    enforcePublicRateLimit(request, action),
}))
vi.mock('@/server/api/logger', () => ({
  log: (...args: unknown[]) => log(...args),
}))

const health = await import('@/app/api/v1/health/route')
const openapi = await import('@/app/api/v1/openapi/route')
const vitals = await import('@/app/api/v1/vitals/route')
const backfill = await import('@/app/api/v1/internal/backfill-reminders/route')

const ORIGIN = 'https://lifedeck.test/api/v1'

beforeEach(() => {
  vi.resetAllMocks()
  enforcePublicRateLimit.mockResolvedValue(null)
  isAuthorizedCron.mockReturnValue(true)
})

describe('GET /health', () => {
  const check = () => health.GET(new Request(`${ORIGIN}/health`))

  it.each([
    ['ok', 200],
    ['degraded', 200],
    ['down', 503],
  ])('answers a report that is %s with %i', async (status, code) => {
    container.checkHealth.mockResolvedValue({ status, components: [] })

    const response = await check()

    expect(response.status).toBe(code)
    expect((await response.json()).data.status).toBe(status)
  })

  it('answers a probe that threw as a server error', async () => {
    container.checkHealth.mockRejectedValue(new Error('boom'))

    expect((await check()).status).toBe(500)
  })
})

describe('GET /openapi', () => {
  it('serves the document as it is', async () => {
    const response = await openapi.GET(new Request(`${ORIGIN}/openapi`))

    expect(await response.json()).toEqual({ openapi: '3.1.0' })
  })
})

describe('POST /vitals', () => {
  const report = (body: string) =>
    vitals.POST(new Request(`${ORIGIN}/vitals`, { method: 'POST', body }))

  it('logs a metric with its typed fields', async () => {
    const response = await report(
      JSON.stringify({ name: 'LCP', value: 1200, rating: 'good', id: 'v1' }),
    )

    expect(response.status).toBe(200)
    expect(log).toHaveBeenCalledWith('info', 'web-vital', {
      name: 'LCP',
      value: 1200,
      rating: 'good',
      id: 'v1',
    })
  })

  it('blanks a field of the wrong type instead of logging it', async () => {
    await report(JSON.stringify({ name: 'CLS', value: '1', rating: 2, id: 3 }))

    expect(log).toHaveBeenCalledWith('info', 'web-vital', {
      name: 'CLS',
      value: null,
      rating: null,
      id: null,
    })
  })

  it.each([
    ['a body that is not JSON', 'nope'],
    ['a metric without a name', JSON.stringify({ value: 1 })],
  ])('accepts %s and logs nothing', async (_, body) => {
    const response = await report(body)

    expect(response.status).toBe(200)
    expect(log).not.toHaveBeenCalled()
  })

  it('answers with the limiter when the caller is throttled', async () => {
    enforcePublicRateLimit.mockResolvedValue(
      NextResponse.json({}, { status: 429 }),
    )

    expect((await report('{}')).status).toBe(429)
    expect(enforcePublicRateLimit).toHaveBeenCalledWith(
      expect.any(Request),
      'vitals',
    )
  })

  it('answers a limiter that threw as a server error', async () => {
    enforcePublicRateLimit.mockRejectedValue(new Error('redis'))

    expect((await report('{}')).status).toBe(500)
  })
})

describe('reminder backfill', () => {
  const run = (method: 'GET' | 'POST') =>
    backfill[method](
      new Request(`${ORIGIN}/internal/backfill-reminders`, { method }),
    )

  it.each(['GET', 'POST'] as const)(
    'warms the database and enqueues on %s',
    async method => {
      container.enqueueReminderBackfill.mockResolvedValue({ enqueued: 3 })

      const response = await run(method)

      expect(response.status).toBe(200)
      expect(warmDb).toHaveBeenCalledOnce()
      expect((await response.json()).data).toEqual({ enqueued: 3 })
    },
  )

  it('refuses a caller without the cron secret before touching the database', async () => {
    isAuthorizedCron.mockReturnValue(false)

    expect((await run('POST')).status).toBe(401)
    expect(warmDb).not.toHaveBeenCalled()
  })

  it('answers a failed enqueue as a server error', async () => {
    container.enqueueReminderBackfill.mockRejectedValue(new Error('db'))

    expect((await run('POST')).status).toBe(500)
  })
})
