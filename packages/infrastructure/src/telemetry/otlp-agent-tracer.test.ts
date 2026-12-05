import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentSpan } from '@lifedeck/application'
import {
  createOtlpAgentTracer,
  parseOtlpHeaders,
  toOtlpPayload,
} from '@/telemetry/otlp-agent-tracer'

const SETTINGS = {
  endpoint: 'https://collector.test/otlp//',
  headers: { authorization: 'Bearer token' },
  serviceName: 'lifedeck-web',
  serviceVersion: 'abc1234',
}
const STARTED = new Date('2026-12-05T12:00:00.000Z')

const step: AgentSpan = {
  kind: 'step',
  name: 'step 0',
  turnId: 'turn-1',
  promptVersion: 'v9',
  startedAt: STARTED,
  latencyMs: 400.4,
  model: 'gpt-5-mini',
  inputTokens: 1200,
  outputTokens: 40,
  finishReason: 'tool-calls',
}
const tool: AgentSpan = {
  kind: 'tool',
  name: 'create_task',
  turnId: 'turn-1',
  promptVersion: 'v9',
  startedAt: STARTED,
  latencyMs: 35,
  ok: false,
}

const turn: AgentSpan = {
  kind: 'turn',
  name: 'turn',
  turnId: 'turn-1',
  promptVersion: 'v9',
  startedAt: STARTED,
  latencyMs: 900,
  ok: true,
}

function spansOf(payload: ReturnType<typeof toOtlpPayload>) {
  return payload.resourceSpans[0]!.scopeSpans[0]!.spans
}

function attributesOf(span: ReturnType<typeof spansOf>[number]) {
  return Object.fromEntries(
    span.attributes.map(({ key, value }) => [key, Object.values(value)[0]]),
  )
}

describe('toOtlpPayload', () => {
  const payload = toOtlpPayload(
    [step, tool],
    SETTINGS,
    () => '00000000000000aa',
  )
  const [model, ran] = spansOf(payload)

  it('names the service on the resource', () => {
    expect(payload.resourceSpans[0]!.resource.attributes).toEqual([
      { key: 'service.name', value: { stringValue: 'lifedeck-web' } },
      { key: 'service.version', value: { stringValue: 'abc1234' } },
    ])
  })

  it('writes the turn as the root the steps and tools hang from', () => {
    const [root, child, later] = spansOf(
      toOtlpPayload([turn, step, tool], SETTINGS, () => 'feedfacefeedface'),
    )

    expect(root!.name).toBe('invoke_agent lifedeck-assistant')
    expect(root!.spanId).toMatch(/^[0-9a-f]{16}$/)
    expect(root).not.toHaveProperty('parentSpanId')
    expect(root!.status).toEqual({ code: 1 })
    expect(attributesOf(root!)).toMatchObject({
      'gen_ai.operation.name': 'invoke_agent',
      'gen_ai.agent.name': 'lifedeck-assistant',
    })
    expect(child).toMatchObject({
      spanId: 'feedfacefeedface',
      parentSpanId: root!.spanId,
    })
    expect(later).toMatchObject({ parentSpanId: root!.spanId })
  })

  it('gives another turn another root', () => {
    const ids = ['turn-1', 'turn-2'].map(
      turnId =>
        spansOf(toOtlpPayload([{ ...turn, turnId }], SETTINGS, () => 'x'))[0]!
          .spanId,
    )

    expect(ids[0]).not.toBe(ids[1])
  })

  it('puts the spans of one turn in one trace, with valid ids', () => {
    expect(model!.traceId).toMatch(/^[0-9a-f]{32}$/)
    expect(ran!.traceId).toBe(model!.traceId)
    expect(model!.spanId).toMatch(/^[0-9a-f]{16}$/)
    expect(
      spansOf(
        toOtlpPayload([{ ...step, turnId: 'turn-2' }], SETTINGS, () => 'x'),
      )[0]!.traceId,
    ).not.toBe(model!.traceId)
  })

  it('writes a model step as a client span with its usage', () => {
    expect(model).toMatchObject({
      name: 'chat gpt-5-mini',
      kind: 3,
      startTimeUnixNano: '1796472000000000000',
      endTimeUnixNano: '1796472000400000000',
      status: {},
    })
    expect(attributesOf(model!)).toEqual({
      'gen_ai.operation.name': 'chat',
      'gen_ai.request.model': 'gpt-5-mini',
      'gen_ai.usage.input_tokens': '1200',
      'gen_ai.usage.output_tokens': '40',
      'gen_ai.response.finish_reasons': {
        values: [{ stringValue: 'tool-calls' }],
      },
      'lifedeck.step': 'step 0',
      'lifedeck.turn_id': 'turn-1',
      'lifedeck.prompt_version': 'v9',
    })
  })

  it('writes a tool as an internal span that failed or succeeded', () => {
    expect(ran).toMatchObject({
      name: 'execute_tool create_task',
      kind: 1,
      status: { code: 2 },
    })
    expect(attributesOf(ran!)).toMatchObject({
      'gen_ai.operation.name': 'execute_tool',
      'gen_ai.tool.name': 'create_task',
    })
    expect(
      spansOf(toOtlpPayload([{ ...tool, ok: true }], SETTINGS, () => 'x'))[0]!
        .status,
    ).toEqual({ code: 1 })
  })

  it('names a step whose model is unknown and leaves the version out', () => {
    const { serviceVersion: _, ...unversioned } = SETTINGS
    const bare = toOtlpPayload(
      [{ ...step, model: undefined, finishReason: undefined }],
      unversioned,
      () => 'x',
    )

    expect(spansOf(bare)[0]!.name).toBe('chat model')
    expect(attributesOf(spansOf(bare)[0]!)).not.toHaveProperty(
      'gen_ai.response.finish_reasons',
    )
    expect(bare.resourceSpans[0]!.resource.attributes).toHaveLength(1)
  })
})

describe('createOtlpAgentTracer', () => {
  const send = vi.fn()
  const onError = vi.fn()
  let deferred: Promise<void>[] = []
  const tracer = () =>
    createOtlpAgentTracer(SETTINGS, {
      fetch: send as unknown as typeof fetch,
      defer: task => {
        deferred.push(task)
      },
      onError,
      windowMs: 100,
    })
  const settle = async () => {
    await vi.advanceTimersByTimeAsync(100)
    await Promise.all(deferred)
  }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetAllMocks()
    deferred = []
    send.mockResolvedValue({ ok: true, status: 200 })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('sends the spans of one window as one request and keeps it alive', async () => {
    const otlp = tracer()
    otlp.span(step)
    otlp.span(tool)

    expect(send).not.toHaveBeenCalled()
    expect(deferred).toHaveLength(1)
    await settle()

    expect(send).toHaveBeenCalledOnce()
    const [url, init] = send.mock.calls[0]!
    expect(url).toBe('https://collector.test/otlp/v1/traces')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({
      'content-type': 'application/json',
      authorization: 'Bearer token',
    })
    expect(spansOf(JSON.parse(init.body))).toHaveLength(2)
  })

  it('starts a new request for a span that arrives after the window', async () => {
    const otlp = tracer()
    otlp.span(step)
    await settle()
    otlp.span(tool)
    await settle()

    expect(send).toHaveBeenCalledTimes(2)
    expect(spansOf(JSON.parse(send.mock.calls[1]![1].body))).toHaveLength(1)
  })

  it.each([
    [
      'a collector that refuses',
      () => send.mockResolvedValue({ ok: false, status: 401 }),
    ],
    ['a network failure', () => send.mockRejectedValue(new Error('offline'))],
  ])('reports %s and never throws into the turn', async (_, arrange) => {
    arrange()
    const otlp = tracer()

    expect(() => otlp.span(step)).not.toThrow()
    await settle()

    expect(onError).toHaveBeenCalledOnce()
    expect(onError.mock.calls[0]![0]).toBeInstanceOf(Error)
  })

  it('works with nothing but an endpoint', async () => {
    const global = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 500 }))
    const otlp = createOtlpAgentTracer(SETTINGS)

    otlp.span(step)
    await vi.advanceTimersByTimeAsync(250)

    expect(global).toHaveBeenCalledOnce()
    const body = JSON.parse(global.mock.calls[0]![1]!.body as string)
    expect(spansOf(body)[0]!.spanId).toMatch(/^[0-9a-f]{16}$/)
    global.mockRestore()
  })
})

describe('parseOtlpHeaders', () => {
  it('reads comma separated pairs and decodes their values', () => {
    expect(
      parseOtlpHeaders(' authorization=Basic%20abc%3D , x-scope = team=a ,'),
    ).toEqual({ authorization: 'Basic abc=', 'x-scope': 'team=a' })
  })

  it('keeps a value that is not valid percent-encoding as it is', () => {
    expect(parseOtlpHeaders('x-key=100%')).toEqual({ 'x-key': '100%' })
  })

  it.each([undefined, '', 'no-equals', '=orphan'])(
    'answers no header for %j',
    raw => {
      expect(parseOtlpHeaders(raw)).toEqual({})
    },
  )
})
