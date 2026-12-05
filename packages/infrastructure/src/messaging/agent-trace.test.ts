import { describe, expect, it, vi } from 'vitest'
import type { AgentSpan } from '@lifedeck/application'
import { NO_TRACER, startTurnTrace } from '@/messaging/agent-trace'
import { PROMPT_VERSION } from '@/messaging/assistant-prompt'

function setup() {
  const spans: AgentSpan[] = []
  let time = 1_000
  const trace = startTurnTrace(
    { span: span => spans.push(span) },
    'turn-1',
    () => time,
  )
  return {
    spans,
    trace,
    advance: (ms: number) => {
      time += ms
    },
  }
}

type Tool = { execute: (input: unknown, options: unknown) => Promise<unknown> }

describe('startTurnTrace', () => {
  it('emits one span per step, each timed from the end of the previous one', () => {
    const { spans, trace, advance } = setup()

    advance(400)
    trace.step({
      usage: { inputTokens: 1200, outputTokens: 40 },
      finishReason: 'tool-calls',
      response: { modelId: 'gemini-2.5-flash' },
    })
    advance(250)
    trace.step({ finishReason: 'stop' })

    expect(spans).toEqual([
      {
        kind: 'step',
        name: 'step 0',
        turnId: 'turn-1',
        promptVersion: PROMPT_VERSION,
        startedAt: new Date(1_000),
        latencyMs: 400,
        model: 'gemini-2.5-flash',
        inputTokens: 1200,
        outputTokens: 40,
        finishReason: 'tool-calls',
      },
      {
        kind: 'step',
        name: 'step 1',
        turnId: 'turn-1',
        promptVersion: PROMPT_VERSION,
        startedAt: new Date(1_400),
        latencyMs: 250,
        model: undefined,
        inputTokens: undefined,
        outputTokens: undefined,
        finishReason: 'stop',
      },
    ])
  })

  it('emits a span per tool call and hands the result through', async () => {
    const { spans, trace, advance } = setup()
    const tools = trace.tools({
      getToday: {
        execute: async () => {
          advance(30)
          return { tasks: [] }
        },
      },
      describeOnly: { description: 'no execute' },
    })

    const result = await (tools.getToday as Tool).execute({}, {})

    expect(result).toEqual({ tasks: [] })
    expect(tools.describeOnly).toEqual({ description: 'no execute' })
    expect(spans).toEqual([
      {
        kind: 'tool',
        name: 'getToday',
        turnId: 'turn-1',
        promptVersion: PROMPT_VERSION,
        startedAt: new Date(1_000),
        latencyMs: 30,
        ok: true,
      },
    ])
  })

  it('marks a tool that threw and lets the error through', async () => {
    const { spans, trace } = setup()
    const tools = trace.tools({
      createTask: {
        execute: async () => {
          throw new Error('database is down')
        },
      },
    })

    await expect((tools.createTask as Tool).execute({}, {})).rejects.toThrow(
      'database is down',
    )
    expect(spans).toMatchObject([
      { kind: 'tool', name: 'createTask', ok: false },
    ])
  })

  it('emits the turn as one span from its start to its end', () => {
    const span = vi.fn()
    const times = [1_000, 1_900]
    const trace = startTurnTrace({ span }, 'turn-9', () => times.shift()!)

    trace.end(false)

    expect(span).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'turn',
        name: 'turn',
        turnId: 'turn-9',
        startedAt: new Date(1_000),
        latencyMs: 900,
        ok: false,
      }),
    )
  })

  it('never lets a failing tracer break the turn', async () => {
    const span = vi.fn(() => {
      throw new Error('tracer is down')
    })
    const trace = startTurnTrace({ span }, 'turn-1')
    const tools = trace.tools({ getToday: { execute: async () => 'ok' } })

    expect(() => trace.step({})).not.toThrow()
    await expect((tools.getToday as Tool).execute({}, {})).resolves.toBe('ok')
    expect(span).toHaveBeenCalledTimes(2)
  })

  it('has a tracer that does nothing', () => {
    expect(NO_TRACER.span({} as AgentSpan)).toBeUndefined()
  })
})
