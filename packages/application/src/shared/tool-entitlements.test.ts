import { describe, expect, it } from 'vitest'
import { gateTools } from '@/shared/tool-entitlements'

describe('gateTools', () => {
  it('keeps every tool when nothing requires an entitlement', () => {
    const gated = gateTools({ a: 1, b: 2 }, [])
    expect(Object.keys(gated)).toEqual(['a', 'b'])
  })

  it('drops a tool whose required entitlement is not granted', () => {
    const gated = gateTools({ a: 1, findTime: 2 }, [], {
      findTime: 'smartScheduling',
    })
    expect(Object.keys(gated)).toEqual(['a'])
  })

  it('drops a granted tool whose feature is switched off', () => {
    const gated = gateTools(
      { a: 1, findClient: 2 },
      ['booking'],
      { findClient: 'booking' },
      ['booking'],
    )
    expect(Object.keys(gated)).toEqual(['a'])
  })

  it('keeps a gated tool once the entitlement is granted', () => {
    const gated = gateTools({ a: 1, findTime: 2 }, ['smartScheduling'], {
      findTime: 'smartScheduling',
    })
    expect(Object.keys(gated)).toEqual(['a', 'findTime'])
  })
})
