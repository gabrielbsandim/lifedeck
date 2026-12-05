import type {
  VideoAccountTokens,
  VideoMeeting,
  VideoMeetingProvider,
  VideoTokens,
} from '@lifedeck/application'
import { revokeGoogleGrant } from '@/http/revoke-google-grant'
import {
  callJson,
  expiryOf,
  refreshTokenOf,
  requestToken,
} from '@/video/oauth-token'

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const API = 'https://meet.googleapis.com/v2'
// Lets the app create Meet spaces and nothing else; it needs Google's OAuth
// verification before accounts outside the test users can grant it.
const SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/meetings.space.created',
]

export type MeetConfig = {
  clientId: string
  clientSecret: string
  redirectUri: string
}

type MeetSpace = { name: string; meetingUri: string }
type IdClaims = { sub?: string; email?: string }

function claimsOf(idToken: string | undefined): IdClaims {
  const payload = idToken?.split('.')[1]
  if (!payload) {
    return {}
  }
  try {
    return JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as IdClaims
  } catch {
    return {}
  }
}

/**
 * Google Meet through the Meet REST API, for hosts whose calendar is not
 * Google. A Meet space has no start time, so moving a booking keeps the same
 * link, and a space cannot be deleted, only left unused.
 */
export class MeetMeetingProvider implements VideoMeetingProvider {
  readonly provider = 'meet' as const

  constructor(private readonly config: MeetConfig) {}

  authUrl(state: string): string {
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      scope: SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state,
    })
    return `${AUTH_ENDPOINT}?${params.toString()}`
  }

  async exchangeCode(code: string): Promise<VideoAccountTokens> {
    const reply = await requestToken(TOKEN_ENDPOINT, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.config.redirectUri,
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
    })
    const claims = claimsOf(reply.id_token)
    return {
      accessToken: reply.access_token,
      refreshToken: refreshTokenOf(reply, ''),
      expiresAt: expiryOf(reply),
      accountEmail: claims.email ?? null,
      externalAccountId: claims.sub ?? '',
    }
  }

  // Google keeps the same refresh token unless it sends a new one.
  async refreshTokens(refreshToken: string): Promise<VideoTokens> {
    const reply = await requestToken(TOKEN_ENDPOINT, {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
    })
    return {
      accessToken: reply.access_token,
      refreshToken: refreshTokenOf(reply, refreshToken),
      expiresAt: expiryOf(reply),
      accountEmail: null,
    }
  }

  revokeGrant(refreshToken: string): Promise<void> {
    return revokeGoogleGrant(refreshToken)
  }

  async createMeeting(accessToken: string): Promise<VideoMeeting> {
    const made = await callJson<MeetSpace>(
      `${API}/spaces`,
      'POST',
      accessToken,
      { config: { accessType: 'OPEN' } },
    )
    if (!made) {
      throw new Error('Google Meet returned no space.')
    }
    return { externalId: made.name, joinUrl: made.meetingUri }
  }

  async updateMeeting(): Promise<void> {}

  async deleteMeeting(): Promise<void> {}
}
