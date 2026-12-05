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
