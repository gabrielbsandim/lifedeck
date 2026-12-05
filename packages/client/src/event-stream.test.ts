import { describe, expect, it } from 'vitest'
import { readEvents, takeEvents } from '@/event-stream'

function streamOf(...chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk))
      }
      controller.close()
    },
  })
}

describe('takeEvents', () => {
  it('returns whole events and keeps the unfinished tail', () => {
    const { events, rest } = takeEvents(
      'event: progress\ndata: {"tool":"getToday"}\n\nevent: result\ndata: {"sta',
    )

    expect(events).toEqual([{ event: 'progress', data: { tool: 'getToday' } }])
    expect(rest).toBe('event: result\ndata: {"sta')
  })

  it('skips a block that carries no data, such as a keep-alive comment', () => {
    expect(takeEvents(': ping\n\n').events).toEqual([])
  })

  it('names an event that came without a name', () => {
    expect(takeEvents('data: 1\n\n').events).toEqual([
      { event: 'message', data: 1 },
    ])
  })

  it('skips data that is not JSON instead of failing the turn', () => {
    expect(takeEvents('event: progress\ndata: {oops\n\n').events).toEqual([])
  })
})

describe('readEvents', () => {
  it('joins an event split across network chunks', async () => {
    const seen: unknown[] = []

    await readEvents(
      streamOf(
        'event: prog',
        'ress\ndata: {"a":',
        '1}\n\nevent: result\n',
        'data: {"b":2}\n\n',
      ),
      event => seen.push(event),
    )

    expect(seen).toEqual([
      { event: 'progress', data: { a: 1 } },
      { event: 'result', data: { b: 2 } },
    ])
  })

  it('keeps a character that arrives in two halves whole', async () => {
    const bytes = new TextEncoder().encode('event: result\ndata: "é"\n\n')
    const cut = bytes.indexOf(0xc3) + 1
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, cut))
        controller.enqueue(bytes.slice(cut))
        controller.close()
      },
    })
    const seen: unknown[] = []

    await readEvents(stream, event => seen.push(event))

    expect(seen).toEqual([{ event: 'result', data: 'é' }])
  })
})
