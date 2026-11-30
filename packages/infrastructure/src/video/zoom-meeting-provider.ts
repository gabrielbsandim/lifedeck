import type {
  VideoAccountTokens,
  VideoMeeting,
  VideoMeetingInput,
  VideoMeetingProvider,
  VideoTokens,
} from '@lifedeck/application'
import {
  callJson,
  expiryOf,
  refreshTokenOf,
  requestToken,
} from '@/video/oauth-token'

const AUTH_ENDPOINT = 'https://zoom.us/oauth/authorize'
const TOKEN_ENDPOINT = 'https://zoom.us/oauth/token'
const API = 'https://api.zoom.us/v2'
const MINUTE_MS = 60_000
const SCHEDULED_MEETING = 2

export type ZoomConfig = {
  clientId: string
  clientSecret: string
  redirectUri: string
}

type ZoomUser = { id: string; email?: string }
type ZoomMeeting = { id: number | string; join_url: string }

function meetingBody(input: VideoMeetingInput) {
  return {
    topic: input.title,
    type: SCHEDULED_MEETING,
    start_time: input.startsAt.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    duration: Math.round(
      (input.endsAt.getTime() - input.startsAt.getTime()) / MINUTE_MS,
    ),
    timezone: input.timeZone,
    settings: { join_before_host: true, waiting_room: false },
  }
}

export class ZoomMeetingProvider implements VideoMeetingProvider {
  readonly provider = 'zoom' as const

  constructor(private readonly config: ZoomConfig) {}

  authUrl(state: string): string {
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      state,
    })
    return `${AUTH_ENDPOINT}?${params.toString()}`
  }

  async exchangeCode(code: string): Promise<VideoAccountTokens> {
    const reply = await requestToken(
      TOKEN_ENDPOINT,
      {
        grant_type: 'authorization_code',
        code,
        redirect_uri: this.config.redirectUri,
      },
      this.basicAuth(),
    )
    const user = await callJson<ZoomUser>(
      `${API}/users/me`,
      'GET',
      reply.access_token,
    )
    return {
      accessToken: reply.access_token,
      refreshToken: refreshTokenOf(reply, ''),
      expiresAt: expiryOf(reply),
      accountEmail: user?.email ?? null,
      externalAccountId: user?.id ?? '',
    }
  }

  async refreshTokens(refreshToken: string): Promise<VideoTokens> {
    const reply = await requestToken(
      TOKEN_ENDPOINT,
      { grant_type: 'refresh_token', refresh_token: refreshToken },
      this.basicAuth(),
    )
    return {
      accessToken: reply.access_token,
      refreshToken: refreshTokenOf(reply, refreshToken),
      expiresAt: expiryOf(reply),
      accountEmail: null,
    }
  }

  async createMeeting(
    accessToken: string,
    input: VideoMeetingInput,
  ): Promise<VideoMeeting> {
    const made = await callJson<ZoomMeeting>(
      `${API}/users/me/meetings`,
      'POST',
      accessToken,
      meetingBody(input),
    )
    if (!made) {
      throw new Error('Zoom returned no meeting.')
    }
    return { externalId: String(made.id), joinUrl: made.join_url }
  }

  async updateMeeting(
    accessToken: string,
    externalId: string,
    input: VideoMeetingInput,
  ): Promise<void> {
    await callJson(
      `${API}/meetings/${encodeURIComponent(externalId)}`,
      'PATCH',
      accessToken,
      meetingBody(input),
    )
  }

  async deleteMeeting(accessToken: string, externalId: string): Promise<void> {
    await callJson(
      `${API}/meetings/${encodeURIComponent(externalId)}`,
      'DELETE',
      accessToken,
    )
  }

  private basicAuth(): Record<string, string> {
    const pair = `${this.config.clientId}:${this.config.clientSecret}`
    return { authorization: `Basic ${Buffer.from(pair).toString('base64')}` }
  }
}
