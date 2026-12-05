import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { bytesToBase64Url, exchangeBody, toBase64Url } from '@/lib/auth/pkce'

describe('bytesToBase64Url', () => {
  it('matches the platform encoding for every tail length', () => {
    for (const length of [0, 1, 2, 3, 31, 32]) {
      const bytes = Uint8Array.from(
        { length },
        (_, index) => (index * 37) % 256,
      )
      expect(bytesToBase64Url(bytes)).toBe(
        Buffer.from(bytes).toString('base64url'),
      )
    }
  })

  it('makes a 43 character verifier out of 32 bytes', () => {
    expect(bytesToBase64Url(new Uint8Array(32).fill(255))).toHaveLength(43)
  })
})

describe('toBase64Url', () => {
  it('turns the digest the device returns into the challenge the server computes', () => {
    const verifier = 'a-verifier-only-the-app-that-started-it-knows'
    const digest = createHash('sha256').update(verifier)
    const copy = digest.copy()

    expect(toBase64Url(digest.digest('base64'))).toBe(copy.digest('base64url'))
  })
})

describe('exchangeBody', () => {
  it('sends the verifier when there is one and the code alone otherwise', () => {
    expect(exchangeBody('c', 'v')).toEqual({ code: 'c', verifier: 'v' })
    expect(exchangeBody('c', null)).toEqual({ code: 'c' })
  })
})
