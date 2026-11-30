import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { verifyZoomSignature, zoomUrlValidation } from '@/video/zoom-webhook'

const SECRET = 'webhook-secret'
const NOW = 1_764_417_600_000
const TIMESTAMP = String(NOW / 1000)
const BODY = '{"event":"app_deauthorized"}'

function sign(body: string, timestamp = TIMESTAMP): string {
  const digest = createHmac('sha256', SECRET)
    .update(`v0:${timestamp}:${body}`)
    .digest('hex')
  return `v0=${digest}`
}

describe('Zoom webhook', () => {
  it('accepts a fresh request signed with the secret', () => {
    expect(
      verifyZoomSignature({
        secret: SECRET,
        timestamp: TIMESTAMP,
        signature: sign(BODY),
        body: BODY,
        now: NOW,
      }),
    ).toBe(true)
  })

  it('refuses a tampered, stale, unsigned or unconfigured request', () => {
    const base = {
      secret: SECRET,
      timestamp: TIMESTAMP,
      signature: sign(BODY),
      body: BODY,
      now: NOW,
    }
    expect(verifyZoomSignature({ ...base, body: '{}' })).toBe(false)
    expect(verifyZoomSignature({ ...base, now: NOW + 10 * 60_000 })).toBe(false)
    expect(verifyZoomSignature({ ...base, signature: null })).toBe(false)
    expect(verifyZoomSignature({ ...base, signature: 'v0=short' })).toBe(false)
    expect(verifyZoomSignature({ ...base, secret: '' })).toBe(false)
    expect(verifyZoomSignature({ ...base, timestamp: 'soon' })).toBe(false)
  })

  it('answers the URL validation challenge', () => {
    const expected = createHmac('sha256', SECRET).update('plain').digest('hex')
    expect(zoomUrlValidation(SECRET, 'plain')).toEqual({
      plainToken: 'plain',
      encryptedToken: expected,
    })
  })
})
