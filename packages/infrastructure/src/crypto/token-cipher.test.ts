import { describe, expect, it } from 'vitest'
import { createTokenCipher } from '@/crypto/token-cipher'

describe('token-cipher', () => {
  describe('with a configured key', () => {
    const cipher = createTokenCipher({
      key: ' unit-test-secret ',
      required: true,
    })

    it('round-trips a token through encryption', () => {
      const sealed = cipher.encrypt('refresh-token-123')
      expect(sealed).toMatch(/^enc:v1:/)
      expect(sealed).not.toContain('refresh-token-123')
      expect(cipher.decrypt(sealed)).toBe('refresh-token-123')
    })

    it('reads what another cipher with the same key wrote', () => {
      const other = createTokenCipher({
        key: 'unit-test-secret',
        required: false,
      })
      expect(other.decrypt(cipher.encrypt('token'))).toBe('token')
    })

    it('passes through values that are not encrypted', () => {
      expect(cipher.decrypt('plain-value')).toBe('plain-value')
    })

    it('returns malformed ciphertext untouched', () => {
      expect(cipher.decrypt('enc:v1:onlyonepart')).toBe('enc:v1:onlyonepart')
    })
  })

  describe('without a configured key', () => {
    it('stores tokens as plaintext when the key is not required', () => {
      const cipher = createTokenCipher({ required: false })
      expect(cipher.encrypt('token')).toBe('token')
    })

    it('refuses to store plaintext tokens when the key is required', () => {
      const cipher = createTokenCipher({ key: '  ', required: true })
      expect(() => cipher.encrypt('token')).toThrow(/CALENDAR_TOKEN_KEY/)
    })

    it('cannot decrypt an encrypted value and returns it as-is', () => {
      const cipher = createTokenCipher({ required: true })
      expect(cipher.decrypt('enc:v1:a:b:c')).toBe('enc:v1:a:b:c')
    })
  })
})
