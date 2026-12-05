// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { proxy } from '@/proxy'

const FORWARDED = 'x-middleware-request-x-request-id'

function send(path: string, headers: Record<string, string> = {}) {
  return proxy(new NextRequest(`https://lifedeck.test${path}`, { headers }))
}

describe('proxy request id', () => {
  it.each([['/api/v1/health'], ['/api/v1/tasks'], ['/app']])(
    'gives %s the same id on the forwarded request and on the response',
    path => {
      const response = send(path)

      const id = response.headers.get('x-request-id')
      expect(id).toMatch(/^[0-9a-f-]{36}$/)
      expect(response.headers.get(FORWARDED)).toBe(id)
    },
  )

  it('ignores an id sent by the caller', () => {
    const response = send('/api/v1/tasks', {
      'x-request-id': 'chosen-by-caller',
    })

    expect(response.headers.get('x-request-id')).not.toBe('chosen-by-caller')
    expect(response.headers.get(FORWARDED)).not.toBe('chosen-by-caller')
  })

  it('keeps the content security policy on pages', () => {
    expect(send('/app').headers.get('content-security-policy')).toContain(
      "default-src 'self'",
    )
  })
})

describe('proxy cross-origin', () => {
  it('answers a preflight and sends the headers where an API key works', () => {
    const preflight = proxy(
      new NextRequest('https://lifedeck.test/api/v1/tasks', {
        method: 'OPTIONS',
      }),
    )

    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-origin')).toBe('*')
    expect(
      send('/api/v1/tasks').headers.get('access-control-allow-origin'),
    ).toBe('*')
  })

  it('sends no cross-origin header on first-party routes', () => {
    const preflight = proxy(
      new NextRequest('https://lifedeck.test/api/v1/auth/sign-in', {
        method: 'OPTIONS',
      }),
    )

    expect(preflight.headers.get('access-control-allow-origin')).toBeNull()
    expect(
      send('/api/v1/account/export').headers.get('access-control-allow-origin'),
    ).toBeNull()
    expect(send('/api/v1/sessions/me').headers.get('x-request-id')).toMatch(
      /^[0-9a-f-]{36}$/,
    )
  })
})
