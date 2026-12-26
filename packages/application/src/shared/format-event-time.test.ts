import { describe, expect, it } from 'vitest'
import { formatEventTime } from '@/shared/format-event-time'

const STARTS_AT = '2026-06-21T13:30:00.000Z'

describe('formatEventTime', () => {
  it('formats the time in the requested zone and locale', () => {
    const text = formatEventTime(STARTS_AT, 'pt', 'America/Sao_Paulo')
    expect(text).toContain('10:30')
    expect(text).toContain('jun')
  })

  it('falls back to UTC for an unknown zone', () => {
    expect(formatEventTime(STARTS_AT, 'pt', 'Mars/Olympus')).toBe(
      formatEventTime(STARTS_AT, 'pt', 'UTC'),
    )
  })

  it('returns an unparseable date as it came', () => {
    expect(formatEventTime('soon', 'en', 'UTC')).toBe('soon')
  })
})
