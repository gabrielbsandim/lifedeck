import { getContainer } from '@/server/container'
import { fail, ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

const MAX_BYTES = 512 * 1024

export function POST(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const contentType = request.headers.get('content-type') ?? ''
    const buffer = await request.arrayBuffer()
    if (buffer.byteLength > MAX_BYTES) {
      return fail(
        'VALIDATION_ERROR',
        'The image must be 512 KB or smaller.',
        422,
      )
    }
    const user = await getContainer().setAvatar(userId, {
      data: new Uint8Array(buffer),
      contentType,
    })
    return ok(user)
  })
}

export function DELETE(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const user = await getContainer().removeAvatar(userId)
    return ok(user)
  })
}
