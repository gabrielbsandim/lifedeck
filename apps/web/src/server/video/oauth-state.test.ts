import { describe, expect, it } from 'vitest'
import {
  parseVideoProvider,
  readVideoState,
  videoStateValue,
} from '@/server/video/oauth-state'

describe('video OAuth state', () => {
  it('reads the provider-bound state from the cookie header', () => {
    const request = new Request('https://app.test', {
      headers: { cookie: 'a=1; lifedeck_video_oauth_state=zoom%3As1' },
    })
    expect(readVideoState(request)).toBe(videoStateValue('zoom', 's1'))
    expect(readVideoState(new Request('https://app.test'))).toBeNull()
  })

  it('accepts only known providers', () => {
    expect(parseVideoProvider('teams')).toBe('teams')
    expect(parseVideoProvider('webex')).toBeNull()
  })
})
