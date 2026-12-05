import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto'

const PREFIX = 'enc:v1:'

export type TokenCipher = {
  encrypt(plain: string): string
  decrypt(value: string): string
}

export type TokenCipherOptions = { key?: string; required: boolean }

function encrypt(plain: string, k: Buffer | null, required: boolean): string {
  if (k) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', k, iv)
    const ciphertext = Buffer.concat([
      cipher.update(plain, 'utf8'),
      cipher.final(),
    ])
    const tag = cipher.getAuthTag()
    return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`
  }
  // Fail closed in production: never silently persist tokens in cleartext.
  if (required) {
    throw new Error(
      'CALENDAR_TOKEN_KEY is required to store calendar tokens in production.',
    )
  }
  return plain
}

function decrypt(value: string, k: Buffer | null): string {
  if (!k || !value.startsWith(PREFIX)) {
    return value
  }
  const [ivB, tagB, ctB] = value.slice(PREFIX.length).split(':')
  if (!ivB || !tagB || !ctB) {
    return value
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    k,
    Buffer.from(ivB, 'base64'),
  )
  decipher.setAuthTag(Buffer.from(tagB, 'base64'))
  const plain = Buffer.concat([
    decipher.update(Buffer.from(ctB, 'base64')),
    decipher.final(),
  ])
  return plain.toString('utf8')
}

export function createTokenCipher(options: TokenCipherOptions): TokenCipher {
  const raw = options.key?.trim()
  // Derive a fixed 32-byte key from an arbitrary-length secret.
  const k = raw ? createHash('sha256').update(raw).digest() : null
  return {
    encrypt: plain => encrypt(plain, k, options.required),
    decrypt: value => decrypt(value, k),
  }
}
