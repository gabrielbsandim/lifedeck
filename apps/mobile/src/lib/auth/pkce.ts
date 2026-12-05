// The pure half of PKCE (RFC 7636, S256). The random bytes and the hash come
// from the device, in pkce-store.ts; turning them into text is done here.
const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

/** Unpadded base64url, the alphabet a verifier and a challenge are written in. */
export function bytesToBase64Url(bytes: Uint8Array): string {
  let bits = 0
  let held = 0
  let text = ''
  for (const byte of bytes) {
    held = (held << 8) | byte
    bits += 8
    while (bits >= 6) {
      bits -= 6
      text += ALPHABET[(held >> bits) & 63]
    }
  }
  return bits > 0 ? text + ALPHABET[(held << (6 - bits)) & 63] : text
}

export function toBase64Url(base64: string): string {
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// A build that lost its verifier still sends the code alone, and the server
// refuses it if the sign-in was started with a challenge.
export function exchangeBody(
  code: string,
  verifier: string | null,
): { code: string; verifier?: string } {
  return verifier ? { code, verifier } : { code }
}
