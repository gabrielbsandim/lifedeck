import { NextResponse } from 'next/server'
import { getContainer } from '@/server/container'
import { handleError } from '@/server/api/respond'
import { isFeatureEnabled } from '@/server/api/features'
import { withRequestId } from '@/server/api/request-context'
import { appConfig } from '@/server/config'

async function handlePost(request: Request) {
  try {
    if (!isFeatureEnabled('calendar')) {
      return new NextResponse(null, { status: 404 })
    }
    // Every watch channel is opened with this token, so a notification
    // without it did not come from a channel we created. Production fails
    // closed when no token is set; elsewhere the token stays optional.
    const { google, production } = appConfig()
    const expected = google.calendarWebhookToken
    if (!expected && production) {
      return new NextResponse(null, { status: 401 })
    }
    const provided = request.headers.get('x-goog-channel-token')
    if (expected && provided !== expected) {
      return new NextResponse(null, { status: 401 })
    }
    const channelId = request.headers.get('x-goog-channel-id')
    const resourceState = request.headers.get('x-goog-resource-state')
    // Google sends a one-off `sync` handshake when the channel opens; only
    // act on real change notifications.
    if (channelId && resourceState && resourceState !== 'sync') {
      await getContainer().handleCalendarNotification(channelId)
    }
    return new NextResponse(null, { status: 200 })
  } catch (error) {
    return handleError(error)
  }
}

export const POST = withRequestId(handlePost)
