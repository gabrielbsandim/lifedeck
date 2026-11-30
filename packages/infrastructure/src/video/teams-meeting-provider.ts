import {
  UnsupportedVideoAccountError,
  type VideoAccountTokens,
  type VideoMeeting,
  type VideoMeetingInput,
  type VideoMeetingProvider,
  type VideoTokens,
} from '@lifedeck/application'
import {
  callJson,
  expiryOf,
  refreshTokenOf,
  requestToken,
} from '@/video/oauth-token'

const AUTHORITY = 'https://login.microsoftonline.com/common/oauth2/v2.0'
const GRAPH = 'https://graph.microsoft.com/v1.0'
const SCOPE = 'offline_access User.Read OnlineMeetings.ReadWrite'
// The tenant every personal Microsoft account (outlook.com, Teams free) signs
// in through; Graph has no online meetings for it.
const CONSUMER_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad'

export type TeamsConfig = {
  clientId: string
  clientSecret: string
  redirectUri: string
}

type GraphUser = {
  id: string
  mail?: string | null
  userPrincipalName?: string
}
type GraphMeeting = { id: string; joinWebUrl: string }

function tenantOf(idToken: string | undefined): string | null {
  const payload = idToken?.split('.')[1]
  if (!payload) {
    return null
  }
  try {
    const claims = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as { tid?: string }
    return claims.tid ?? null
  } catch {
    return null
  }
}

function meetingBody(input: VideoMeetingInput) {
  return {
    subject: input.title,
    startDateTime: input.startsAt.toISOString(),
    endDateTime: input.endsAt.toISOString(),
  }
}

export class TeamsMeetingProvider implements VideoMeetingProvider {
  readonly provider = 'teams' as const

  constructor(private readonly config: TeamsConfig) {}

  authUrl(state: string): string {
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      response_type: 'code',
      redirect_uri: this.config.redirectUri,
      response_mode: 'query',
      scope: `openid ${SCOPE}`,
      state,
      prompt: 'select_account',
    })
    return `${AUTHORITY}/authorize?${params.toString()}`
  }

  async exchangeCode(code: string): Promise<VideoAccountTokens> {
    const reply = await requestToken(`${AUTHORITY}/token`, {
      ...this.client(),
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.config.redirectUri,
    })
    if (tenantOf(reply.id_token) === CONSUMER_TENANT) {
      throw new UnsupportedVideoAccountError(
        'Teams calls need a work or school Microsoft account.',
      )
    }
    const user = await callJson<GraphUser>(
      `${GRAPH}/me`,
      'GET',
      reply.access_token,
    )
    return {
      accessToken: reply.access_token,
      refreshToken: refreshTokenOf(reply, ''),
      expiresAt: expiryOf(reply),
      accountEmail: user?.mail ?? user?.userPrincipalName ?? null,
      externalAccountId: user?.id ?? '',
    }
  }

  async refreshTokens(refreshToken: string): Promise<VideoTokens> {
    const reply = await requestToken(`${AUTHORITY}/token`, {
      ...this.client(),
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    })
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
    const made = await callJson<GraphMeeting>(
      `${GRAPH}/me/onlineMeetings`,
      'POST',
      accessToken,
      meetingBody(input),
    )
    if (!made) {
      throw new Error('Teams returned no meeting.')
    }
    return { externalId: made.id, joinUrl: made.joinWebUrl }
  }

  async updateMeeting(
    accessToken: string,
    externalId: string,
    input: VideoMeetingInput,
  ): Promise<void> {
    await callJson(
      `${GRAPH}/me/onlineMeetings/${encodeURIComponent(externalId)}`,
      'PATCH',
      accessToken,
      meetingBody(input),
    )
  }

  async deleteMeeting(accessToken: string, externalId: string): Promise<void> {
    await callJson(
      `${GRAPH}/me/onlineMeetings/${encodeURIComponent(externalId)}`,
      'DELETE',
      accessToken,
    )
  }

  private client(): Record<string, string> {
    return {
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      scope: SCOPE,
    }
  }
}
