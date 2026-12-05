import { describe, expect, it } from 'vitest'
import type { ErrorEvent } from '@sentry/nextjs'
import {
  redact,
  redactErrorText,
  redactLog,
  redactText,
  scrubEvent,
  scrubTransaction,
} from '@/lib/redact'

// Assembled here so the secret scanner does not read a literal token.
const JWT = [
  'eyJhbGciOiJIUzI1NiJ9',
  'eyJzdWIiOiIxMjM0NTY3ODkwIn0',
  'c2lnbmF0dXJl',
].join('.')

describe('redactText', () => {
  it.each([
    ['mail ana.silva+tag@example.com.br now', 'mail [email] now'],
    ['call +55 (67) 99999-1234 today', 'call [phone] today'],
    ['call (67) 99999-1234 today', 'call [phone] today'],
    ['whatsapp 5567999991234 said hi', 'whatsapp [phone] said hi'],
    [`Authorization: Bearer ${JWT}`, 'Authorization: Bearer [token]'],
    [`session ${JWT} expired`, 'session [token] expired'],
    [
      'GET /reset?token=abc123&lang=pt&code=999',
      'GET /reset?token=[redacted]&lang=pt&code=[redacted]',
    ],
  ])('%s', (input, output) => {
    expect(redactText(input)).toBe(output)
  })

  it.each([
    ['2026-12-05T10:00:00.000Z'],
    ['3f2b8c1e-0a4d-4b6f-9c2e-123456789012'],
    ['user cm4x1k2j30000abcd1234efgh failed'],
    ['took 1234 ms across 3 steps'],
  ])('leaves %s alone', text => {
    expect(redactText(text)).toBe(text)
  })
})

describe('redactErrorText', () => {
  it.each([
    [
      'Invalid value "Ana Souza" for field "display_name"',
      'Invalid value "[quoted, 9 chars]" for field "display_name"',
    ],
    [
      "Calendar 'Família Souza' not found",
      "Calendar '[quoted, 13 chars]' not found",
    ],
    [
      'Key (title)=(Rua das Flores 12) already exists.',
      'Key (title)=([quoted, 17 chars]) already exists.',
    ],
    [
      'Key (email)=(ana@example.com) already exists.',
      'Key (email)=([quoted, 7 chars]) already exists.',
    ],
    [
      'duplicate key value violates unique constraint "users_email_key"',
      'duplicate key value violates unique constraint "users_email_key"',
    ],
    [
      "can't read the user's calendar: code `invalid_grant`",
      "can't read the user's calendar: code `invalid_grant`",
    ],
    [
      'Key (user_id)=(cm4x1k2j30000abcd) is missing',
      'Key (user_id)=(cm4x1k2j30000abcd) is missing',
    ],
  ])('%s', (input, output) => {
    expect(redactErrorText(input)).toBe(output)
  })
})

describe('redact', () => {
  it('redacts by key and by shape, at any depth', () => {
    expect(
      redact({
        message: 'sign-in failed for ana@example.com',
        password: 'hunter2',
        headers: { Authorization: `Bearer ${JWT}`, 'x-api-key': 'ld_live_1' },
        usage: { inputTokens: 1200, outputTokens: 80 },
        attendees: [{ phone: '+5567999991234', name: 'Ana' }],
        at: new Date('2026-12-05T10:00:00.000Z'),
        error: new Error('no user ana@example.com'),
        nothing: null,
      }),
    ).toMatchInlineSnapshot(`
      {
        "at": 2026-12-05T10:00:00.000Z,
        "attendees": [
          {
            "name": "Ana",
            "phone": "[phone]",
          },
        ],
        "error": {
          "message": "no user [email]",
          "name": "Error",
        },
        "headers": {
          "Authorization": "[redacted]",
          "x-api-key": "[redacted]",
        },
        "message": "sign-in failed for [email]",
        "nothing": null,
        "password": "[redacted]",
        "usage": {
          "inputTokens": 1200,
          "outputTokens": 80,
        },
      }
    `)
  })

  it('stops at a fixed depth instead of following a cycle', () => {
    const loop: Record<string, unknown> = {}
    loop.self = loop

    expect(JSON.stringify(redact(loop))).toContain('[truncated]')
  })
})

describe('redactLog', () => {
  it('replaces typed text by its length and keeps the rest of the line', () => {
    expect(
      redactLog({
        message: 'task_created',
        title: 'Call Ana Souza about the house on Rua das Flores 12',
        task: { notes: 'she prefers mornings', id: 'task-1' },
        error: 'failed for ana@example.com: no calendar "Casa da Ana"',
        detail: 'Key (name)=(Ana Souza) exists',
        status: 'said "Ana Souza"',
      }),
    ).toEqual({
      message: 'task_created',
      title: '[text, 51 chars]',
      task: { notes: '[text, 20 chars]', id: 'task-1' },
      error: 'failed for [email]: no calendar "[quoted, 11 chars]"',
      detail: 'Key (name)=([quoted, 9 chars]) exists',
      status: 'said "Ana Souza"',
    })
  })

  it('leaves the same keys alone outside a log line', () => {
    expect(redact({ title: 'Checkout' })).toEqual({ title: 'Checkout' })
  })
})

describe('scrubTransaction', () => {
  it('scrubs the name, the request, the user and every span', () => {
    const scrubbed = scrubTransaction({
      type: 'transaction',
      transaction: 'GET /api/v1/shared/x?token=abc',
      user: { id: 'user-1', email: 'ana@example.com' },
      request: { url: 'https://lifedeck.test/reset?token=abc' },
      spans: [
        {
          span_id: 's1',
          trace_id: 't1',
          start_timestamp: 0,
          description: 'GET https://api.test/users?key=abc',
          data: { 'http.query': '?email=ana@example.com' },
        },
        { span_id: 's2', trace_id: 't1', start_timestamp: 0, data: {} },
      ],
    })

    const text = JSON.stringify(scrubbed)
    expect(text).not.toContain('abc')
    expect(text).not.toContain('ana@example.com')
    expect(scrubbed.user).toEqual({ id: 'user-1' })
    expect(scrubbed.spans).toHaveLength(2)
  })

  it('passes a transaction with none of those parts through', () => {
    expect(scrubTransaction({ type: 'transaction' })).toEqual({
      type: 'transaction',
    })
  })
})

describe('scrubEvent', () => {
  it('scrubs every part of an event that can carry personal data', () => {
    const event: ErrorEvent = {
      type: undefined,
      event_id: 'a'.repeat(32),
      message: 'failed for ana@example.com',
      user: { id: 'user-1', email: 'ana@example.com', ip_address: '10.0.0.1' },
      tags: { request_id: '3f2b8c1e-0a4d-4b6f-9c2e-123456789012' },
      request: {
        url: 'https://lifedeck.test/api/v1/auth/reset?token=abc',
        cookies: { session: JWT },
        headers: { cookie: `session=${JWT}`, 'user-agent': 'vitest' },
        data: { email: 'ana@example.com', password: 'hunter2' },
      },
      extra: { phone: '+5567999991234' },
      contexts: { booking: { guest: 'ana@example.com' } },
      breadcrumbs: [{ message: 'POST /sign-in ana@example.com' }],
      exception: {
        values: [{ type: 'Error', value: 'no user ana@example.com' }, {}],
      },
    }

    expect(scrubEvent(event)).toMatchInlineSnapshot(`
      {
        "breadcrumbs": [
          {
            "message": "POST /sign-in [email]",
          },
        ],
        "contexts": {
          "booking": {
            "guest": "[email]",
          },
        },
        "event_id": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "exception": {
          "values": [
            {
              "type": "Error",
              "value": "no user [email]",
            },
            {},
          ],
        },
        "extra": {
          "phone": "[phone]",
        },
        "message": "failed for [email]",
        "request": {
          "data": {
            "email": "[email]",
            "password": "[redacted]",
          },
          "headers": {
            "cookie": "[redacted]",
            "user-agent": "vitest",
          },
          "url": "https://lifedeck.test/api/v1/auth/reset?token=[redacted]",
        },
        "tags": {
          "request_id": "3f2b8c1e-0a4d-4b6f-9c2e-123456789012",
        },
        "type": undefined,
        "user": {
          "id": "user-1",
        },
      }
    `)
  })

  it('passes an event with none of those parts through', () => {
    expect(scrubEvent({ type: undefined, user: { email: 'a@b.co' } })).toEqual({
      type: undefined,
      user: {},
    })
  })
})
