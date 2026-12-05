// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Sentry from '@sentry/nextjs'
import {
  assistantTracer,
  buildAssistantTracer,
} from '@/server/assistant-tracer'

const end = vi.fn()
const after = vi.fn()
const exported = { span: vi.fn() }
const createOtlpAgentTracer = vi.fn()
const config = {
  release: 'abc1234' as string | undefined,
  otel: {
    endpoint: undefined as string | undefined,
    headers: undefined as string | undefined,
    serviceName: 'lifedeck-web',
  },
}

vi.mock('next/server', () => ({
  after: (task: Promise<void>) => after(task),
}))
vi.mock('@/server/config', () => ({ appConfig: () => config }))
vi.mock('@lifedeck/infrastructure', () => ({
  createOtlpAgentTracer: (...args: unknown[]) => createOtlpAgentTracer(...args),
  parseOtlpHeaders: (raw: string | undefined) => (raw ? { parsed: raw } : {}),
}))

vi.mock('@sentry/nextjs', () => ({
  startInactiveSpan: vi.fn(() => ({ end })),
}))

const STARTED = new Date('2026-12-05T12:00:00.000Z')

describe('assistantTracer', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it('logs a step and sends it to Sentry with its timing and usage', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})

    assistantTracer.span({
      kind: 'step',
      name: 'step 0',
      turnId: 'turn-1',
      promptVersion: 'v9',
      startedAt: STARTED,
      latencyMs: 400,
      model: 'gemini-2.5-flash',
      inputTokens: 1200,
      outputTokens: 40,
      finishReason: 'stop',
    })

    expect(JSON.parse(info.mock.calls[0]![0] as string)).toMatchObject({
      message: 'assistant_span',
      kind: 'step',
      turnId: 'turn-1',
      promptVersion: 'v9',
      startedAt: '2026-12-05T12:00:00.000Z',
      latencyMs: 400,
      model: 'gemini-2.5-flash',
      inputTokens: 1200,
      outputTokens: 40,
    })
    expect(Sentry.startInactiveSpan).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'step 0',
        op: 'gen_ai.chat',
        startTime: STARTED,
        attributes: expect.objectContaining({
          'gen_ai.request.model': 'gemini-2.5-flash',
          'gen_ai.usage.input_tokens': 1200,
          'gen_ai.usage.output_tokens': 40,
          'lifedeck.prompt_version': 'v9',
        }),
      }),
    )
    expect(end).toHaveBeenCalledWith(STARTED.getTime() + 400)
  })

  it('sends a tool call as a tool span', () => {
    vi.spyOn(console, 'info').mockImplementation(() => {})

    assistantTracer.span({
      kind: 'tool',
      name: 'createTask',
      turnId: 'turn-1',
      promptVersion: 'v9',
      startedAt: STARTED,
      latencyMs: 30,
      ok: false,
    })

    expect(Sentry.startInactiveSpan).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'createTask',
        op: 'gen_ai.execute_tool',
        attributes: expect.objectContaining({ 'lifedeck.tool_ok': false }),
      }),
    )
  })

  it('sends the turn as an agent span that says how it ended', () => {
    vi.spyOn(console, 'info').mockImplementation(() => {})

    assistantTracer.span({
      kind: 'turn',
      name: 'turn',
      turnId: 'turn-1',
      promptVersion: 'v9',
      startedAt: STARTED,
      latencyMs: 900,
      ok: true,
    })

    expect(Sentry.startInactiveSpan).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'turn',
        op: 'gen_ai.invoke_agent',
        attributes: expect.objectContaining({
          'lifedeck.turn_ok': true,
          'lifedeck.tool_ok': undefined,
        }),
      }),
    )
  })
})

describe('buildAssistantTracer', () => {
  const span = {
    kind: 'tool' as const,
    name: 'createTask',
    turnId: 'turn-1',
    promptVersion: 'v9',
    startedAt: STARTED,
    latencyMs: 30,
    ok: true,
  }
  type Options = {
    defer: (task: Promise<void>) => void
    onError: (error: unknown) => void
  }
  const optionsGiven = () => createOtlpAgentTracer.mock.calls[0]![1] as Options

  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(Sentry.startInactiveSpan).mockReturnValue({ end } as never)
    createOtlpAgentTracer.mockReturnValue(exported)
    config.otel.endpoint = 'https://collector.test'
    config.otel.headers = 'authorization=Bearer%20x'
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('is the plain tracer while no collector is configured', () => {
    config.otel.endpoint = undefined

    expect(buildAssistantTracer()).toBe(assistantTracer)
    expect(createOtlpAgentTracer).not.toHaveBeenCalled()
  })

  it('sends each span to the log, to Sentry and to the collector', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})

    buildAssistantTracer().span(span)

    expect(createOtlpAgentTracer).toHaveBeenCalledWith(
      {
        endpoint: 'https://collector.test',
        headers: { parsed: 'authorization=Bearer%20x' },
        serviceName: 'lifedeck-web',
        serviceVersion: 'abc1234',
      },
      expect.any(Object),
    )
    expect(info).toHaveBeenCalledOnce()
    expect(Sentry.startInactiveSpan).toHaveBeenCalledOnce()
    expect(exported.span).toHaveBeenCalledWith(span)
  })

  it('keeps the request alive for the export, and survives having no request', () => {
    buildAssistantTracer()
    const task = Promise.resolve()

    optionsGiven().defer(task)
    expect(after).toHaveBeenCalledWith(task)

    after.mockImplementation(() => {
      throw new Error('after() was called outside a request scope')
    })
    expect(() => optionsGiven().defer(task)).not.toThrow()
  })

  it('logs a failed export as a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    buildAssistantTracer()

    optionsGiven().onError(new Error('OTLP export answered 401'))

    expect(JSON.parse(warn.mock.calls[0]![0] as string)).toMatchObject({
      message: 'assistant span export failed',
      error: 'Error: OTLP export answered 401',
    })
  })
})
