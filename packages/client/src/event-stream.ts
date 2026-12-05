export type StreamEvent = { event: string; data: unknown }

const SEPARATOR = '\n\n'

function fieldOf(block: string, name: string): string | null {
  const prefix = `${name}: `
  const line = block.split('\n').find(candidate => candidate.startsWith(prefix))
  return line ? line.slice(prefix.length) : null
}

function parseBlock(block: string): StreamEvent | null {
  const data = fieldOf(block, 'data')
  if (data === null) {
    return null
  }
  try {
    return {
      event: fieldOf(block, 'event') ?? 'message',
      data: JSON.parse(data) as unknown,
    }
  } catch {
    return null
  }
}

/** Splits what has arrived so far into whole events and the unfinished tail. */
export function takeEvents(buffer: string): {
  events: StreamEvent[]
  rest: string
} {
  const cut = buffer.lastIndexOf(SEPARATOR)
  if (cut === -1) {
    return { events: [], rest: buffer }
  }
  const events = buffer
    .slice(0, cut)
    .split(SEPARATOR)
    .map(parseBlock)
    .filter((event): event is StreamEvent => event !== null)
  return { events, rest: buffer.slice(cut + SEPARATOR.length) }
}

export async function readEvents(
  stream: ReadableStream<Uint8Array>,
  onEvent: (event: StreamEvent) => void,
): Promise<void> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      return
    }
    const taken = takeEvents(buffer + decoder.decode(value, { stream: true }))
    buffer = taken.rest
    taken.events.forEach(onEvent)
  }
}
