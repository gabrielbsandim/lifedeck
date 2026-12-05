const ALLOWED_METHODS = 'GET, POST, PATCH, DELETE, OPTIONS'
const ALLOWED_HEADERS = 'Authorization, Content-Type, X-API-Key'

// The public API is meant to be consumed cross-origin by third-party apps that
// authenticate with an API key (sent in a header, not a cookie). We therefore
// allow any origin on those routes but deliberately omit
// Access-Control-Allow-Credentials, so browsers never attach the first-party
// session cookie to a cross-origin call.
export function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': ALLOWED_METHODS,
    'Access-Control-Allow-Headers': ALLOWED_HEADERS,
    'Access-Control-Max-Age': '86400',
  }
}

export function isPublicApiPath(pathname: string): boolean {
  return pathname.startsWith('/api/v1/')
}

// The groups an API key can call, plus the two anyone may read. Everything
// else (sign-in, sessions, account, billing, webhooks, cron) is first-party or
// server to server, and a page on another origin has no business reading it.
const CROSS_ORIGIN_GROUPS = new Set([
  'analytics',
  'booking',
  'calendar',
  'daily',
  'habits',
  'health',
  'lists',
  'openapi',
  'recurring-tasks',
  'shared',
  'subtasks',
  'tasks',
])

export function allowsCrossOrigin(pathname: string): boolean {
  if (!isPublicApiPath(pathname)) {
    return false
  }
  const group = pathname.slice('/api/v1/'.length).split('/')[0] ?? ''
  return CROSS_ORIGIN_GROUPS.has(group)
}
