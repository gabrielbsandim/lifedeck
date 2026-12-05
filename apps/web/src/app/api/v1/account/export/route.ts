import { NextResponse } from 'next/server'
import { getContainer } from '@/server/container'
import { route } from '@/server/api/route'

export function GET(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const data = await getContainer().exportUserData(userId, new Date())
    return new NextResponse(JSON.stringify({ data }, null, 2), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': 'attachment; filename="lifedeck-export.json"',
      },
    })
  })
}
