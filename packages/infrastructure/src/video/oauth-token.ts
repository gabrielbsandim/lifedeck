import { httpFetch } from '@/http/http-fetch'

export type TokenReply = {
  access_token: string
  refresh_token?: string
  expires_in?: number
  id_token?: string
}

export async function requestToken(
  url: string,
  body: Record<string, string>,
  headers: Record<string, string> = {},
): Promise<TokenReply> {
  const response = await httpFetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      ...headers,
    },
    body: new URLSearchParams(body),
  })
  if (!response.ok) {
    throw new Error(
      `Token request to ${new URL(url).host} failed (${response.status})`,
    )
  }
  return (await response.json()) as TokenReply
}

export function expiryOf(reply: TokenReply, now = Date.now()): Date {
  return new Date(now + (reply.expires_in ?? 3600) * 1000)
}

export function refreshTokenOf(reply: TokenReply, fallback: string): string {
  return reply.refresh_token ?? fallback
}

export async function callJson<T>(
  url: string,
  method: string,
  accessToken: string,
  body?: unknown,
): Promise<T | null> {
  const response = await httpFetch(url, {
    method,
    headers: {
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (response.status === 404 && method === 'DELETE') {
    return null
  }
  if (!response.ok) {
    throw new Error(
      `${method} ${new URL(url).host} failed (${response.status})`,
    )
  }
  if (response.status === 204) {
    return null
  }
  return (await response.json()) as T
}
