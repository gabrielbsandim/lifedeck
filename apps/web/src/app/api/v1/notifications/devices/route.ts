import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { route } from '@/server/api/route'

// Registers the phone that is signed in as this user for push notifications.
// The app calls it on every start once the OS permission is granted, so it is an
// upsert on the token rather than a create.
export function POST(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const body = await readJson(request)
    await getContainer().registerPushDevice(userId, body)
    return ok({ registered: true })
  })
}

// Called on sign-out. The token travels in the body rather than the query string
// so it stays out of access logs and browser history.
export function DELETE(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const body = await readJson(request)
    await getContainer().unregisterPushDevice(userId, body)
    return ok({ registered: false })
  })
}
