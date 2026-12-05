import { describe, expect, it } from 'vitest'
import {
  allowsCrossOrigin,
  corsHeaders,
  isPublicApiPath,
} from '@/server/api/cors'

describe('cors', () => {
  it('allows any origin without exposing credentials', () => {
    const headers = corsHeaders()
    expect(headers['Access-Control-Allow-Origin']).toBe('*')
    expect(headers['Access-Control-Allow-Credentials']).toBeUndefined()
    expect(headers['Access-Control-Allow-Headers']).toContain('X-API-Key')
    expect(headers['Access-Control-Allow-Methods']).toContain('DELETE')
  })

  it('matches only versioned public API paths', () => {
    expect(isPublicApiPath('/api/v1/tasks')).toBe(true)
    expect(isPublicApiPath('/api/v1/calendar/events')).toBe(true)
    expect(isPublicApiPath('/docs')).toBe(false)
    expect(isPublicApiPath('/api/health')).toBe(false)
  })

  it('answers cross-origin only where an API key is accepted', () => {
    expect(allowsCrossOrigin('/api/v1/tasks')).toBe(true)
    expect(allowsCrossOrigin('/api/v1/calendar/events')).toBe(true)
    expect(allowsCrossOrigin('/api/v1/health')).toBe(true)
    expect(allowsCrossOrigin('/api/v1/auth/sign-in')).toBe(false)
    expect(allowsCrossOrigin('/api/v1/sessions/me')).toBe(false)
    expect(allowsCrossOrigin('/api/v1/account/export')).toBe(false)
    expect(allowsCrossOrigin('/api/v1/billing/checkout')).toBe(false)
    expect(allowsCrossOrigin('/api/v1/internal/dispatch-jobs')).toBe(false)
    expect(allowsCrossOrigin('/api/v1/webhooks/stripe')).toBe(false)
    expect(allowsCrossOrigin('/api/v1/')).toBe(false)
    expect(allowsCrossOrigin('/docs')).toBe(false)
  })
})
