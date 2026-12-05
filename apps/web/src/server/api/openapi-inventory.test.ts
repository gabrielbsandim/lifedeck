// @vitest-environment node
import { readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openApiDocument } from '@/server/api/openapi'

// The document describes what a personal API key can call. Everything else
// is named here with the reason it is left out, so a new route has to pick.
const NOT_FOR_API_KEYS: Record<string, string[]> = {
  'needs a browser session': [
    '/account',
    '/account/activity',
    '/account/assistant-profile',
    '/account/avatar',
    '/account/carry-over',
    '/account/export',
    '/account/password',
    '/account/reminders',
    '/account/timezone',
    '/assistant/chat',
    '/billing/cancel',
    '/billing/checkout',
    '/billing/local-checkout',
    '/billing/subscription',
    '/digest',
    '/lists/{id}/members/{userId}',
    '/lists/{id}/membership',
    '/messaging/whatsapp/pairing',
    '/notifications/devices',
    '/notifications/read',
    '/notifications/{id}/read',
    '/sessions/me',
    '/usage',
  ],
  'creates or ends a session': [
    '/auth/apple',
    '/auth/forgot-password',
    '/auth/guest-claim',
    '/auth/native',
    '/auth/register',
    '/auth/resend-code',
    '/auth/reset-password',
    '/auth/sign-in',
    '/auth/verify',
    '/auth/web-handoff',
    '/sessions',
    '/sessions/guest',
  ],
  'is an OAuth redirect': [
    '/auth/google',
    '/auth/google/callback',
    '/booking/video/{provider}/callback',
    '/booking/video/{provider}/connect',
    '/calendar/google/callback',
    '/calendar/google/connect',
  ],
  'is called by a provider': [
    '/booking/video-webhooks/zoom',
    '/webhooks/abracode',
    '/webhooks/asaas',
    '/webhooks/google',
    '/webhooks/stripe',
    '/webhooks/whatsapp',
  ],
  'is called by the scheduler': [
    '/internal/backfill-reminders',
    '/internal/calendar-maintenance',
    '/internal/dispatch-jobs',
    '/internal/fan-out-jobs',
  ],
  'is read by the operator': ['/internal/webhook-rejections'],
  'is operational': ['/openapi', '/vitals'],
}

const API_ROOT = join(process.cwd(), 'src/app/api/v1')

function routePaths(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const full = join(directory, entry.name)
    if (entry.isDirectory()) {
      return routePaths(full)
    }
    if (entry.name !== 'route.ts') {
      return []
    }
    const segments = relative(API_ROOT, directory).split(sep).filter(Boolean)
    return [`/${segments.join('/').replace(/\[([^\]]+)\]/g, '{$1}')}`]
  })
}

// One route file can serve several documented paths through a trailing
// parameter, such as `/booking/bookings/{id}/{action}`.
function covers(route: string, documented: string): boolean {
  const pattern = route
    .split('/')
    .map(part => (part.startsWith('{') ? '[^/]+' : part))
    .join('/')
  return new RegExp(`^${pattern}$`).test(documented)
}

const documented = Object.keys(
  (openApiDocument as { paths: Record<string, unknown> }).paths,
)
const excluded = Object.values(NOT_FOR_API_KEYS).flat()
const routes = routePaths(API_ROOT).sort()

describe('OpenAPI coverage of the route files', () => {
  it('documents every route or names why it is left out', () => {
    const unaccounted = routes.filter(
      route =>
        !excluded.includes(route) &&
        !documented.some(path => covers(route, path)),
    )

    expect(unaccounted).toEqual([])
  })

  it('documents no path that has no route file', () => {
    const orphans = documented.filter(
      path => !routes.some(route => covers(route, path)),
    )

    expect(orphans).toEqual([])
  })

  it('leaves out no route that is documented or gone', () => {
    const stale = excluded.filter(
      route =>
        !routes.includes(route) || documented.some(path => covers(route, path)),
    )

    expect(stale).toEqual([])
  })
})
