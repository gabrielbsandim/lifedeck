// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as Sentry from '@sentry/nextjs'
import { assistantTracer } from '@/server/assistant-tracer'

const end = vi.fn()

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
})
