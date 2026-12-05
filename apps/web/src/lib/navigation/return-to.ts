const PARAM = 'returnTo'

// A URL parser drops tabs and line breaks before it reads the address, so
// "/<tab>/evil.test" is "//evil.test" by the time the browser navigates.
const FIRST_PRINTABLE = 0x20
const DELETE = 0x7f

function hasControlCharacter(value: string): boolean {
  return [...value].some(character => {
    const code = character.charCodeAt(0)
    return code < FIRST_PRINTABLE || code === DELETE
  })
}

// Same-origin paths only: an absolute or protocol-relative URL here would turn
// the sign-in screen into an open redirect.
export function safeReturnTo(value: string | null | undefined): string | null {
  if (!value?.startsWith('/')) {
    return null
  }
  if (value.startsWith('//') || value.startsWith('/\\')) {
    return null
  }
  if (hasControlCharacter(value)) {
    return null
  }
  return value
}

export function signInPath(destination: string): string {
  const safe = safeReturnTo(destination)
  if (!safe || safe === '/') {
    return '/'
  }
  return `/?${PARAM}=${encodeURIComponent(safe)}`
}

export function returnToFrom(search: string): string | null {
  const target = safeReturnTo(new URLSearchParams(search).get(PARAM))
  return target === '/' ? null : target
}
