import type { VideoProviderName } from '@lifedeck/domain'
import { videoProviderSchema } from '@lifedeck/application'

export const VIDEO_OAUTH_STATE_COOKIE = 'lifedeck_video_oauth_state'

export function parseVideoProvider(raw: string): VideoProviderName | null {
  const parsed = videoProviderSchema.safeParse(raw)
  return parsed.success ? parsed.data : null
}

// The provider rides in the cookie with the state, so a Zoom callback cannot
// complete a consent that was started for Teams.
export function videoStateValue(
  provider: VideoProviderName,
  state: string,
): string {
  return `${provider}:${state}`
}

export function readVideoState(request: Request): string | null {
  const header = request.headers.get('cookie') ?? ''
  const prefix = `${VIDEO_OAUTH_STATE_COOKIE}=`
  const part = header
    .split(';')
    .map(item => item.trim())
    .find(item => item.startsWith(prefix))
  return part ? decodeURIComponent(part.slice(prefix.length)) : null
}
