import { describe, expect, it } from 'vitest'
import {
  MAX_INBOUND_TEXT_CHARS,
  TURN_DEADLINE_MS,
  capToolResult,
  clipInboundText,
} from '@/messaging/turn-limits'

describe('capToolResult', () => {
  it('leaves an ordinary result as it is', () => {
    const result = { tasks: [{ id: 't1', title: 'Buy milk' }], count: 1 }
    expect(capToolResult(result)).toEqual(result)
    expect(capToolResult(undefined)).toBeUndefined()
  })

  it('clips one long string and keeps the rest', () => {
    const capped = capToolResult({
      id: 'e1',
      description: 'x'.repeat(5000),
    }) as { id: string; description: string }
    expect(capped.id).toBe('e1')
    expect(capped.description).toHaveLength(2001)
    expect(capped.description.endsWith('…')).toBe(true)
  })

  it('replaces a result that is still too large', () => {
    const events = Array.from({ length: 100 }, (_, index) => ({
      id: `e${index}`,
      description: 'y'.repeat(1500),
    }))
    expect(capToolResult({ events })).toEqual({
      tooLarge: true,
      message: expect.stringContaining('narrower range'),
    })
  })
})

describe('clipInboundText', () => {
  it('cuts a message at the in-app limit', () => {
    expect(clipInboundText('oi')).toBe('oi')
    expect(clipInboundText('a'.repeat(5000))).toHaveLength(
      MAX_INBOUND_TEXT_CHARS,
    )
  })
})

describe('TURN_DEADLINE_MS', () => {
  it('stays under the 60 s turn lock', () => {
    expect(TURN_DEADLINE_MS).toBeLessThan(60_000)
  })
})
