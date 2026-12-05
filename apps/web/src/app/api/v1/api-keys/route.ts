import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function GET(request: Request) {
  return route(request, { auth: 'session' }, async userId =>
    ok(await getContainer().listApiKeys(userId)),
  )
}

export function POST(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const body = await readJson(request)
    return ok(await getContainer().createApiKey(userId, body), 201)
  })
}
