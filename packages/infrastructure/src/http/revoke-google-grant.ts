import { httpFetch } from '@/http/http-fetch'

const REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke'
const ALREADY_REVOKED = 400

// Google ends the whole grant of this user to this client, whichever token of
// it is sent. A token it no longer knows answers 400, which is the goal.
export async function revokeGoogleGrant(token: string): Promise<void> {
  const response = await httpFetch(REVOKE_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }),
  })
  if (response.ok || response.status === ALREADY_REVOKED) {
    return
  }
  throw new Error(`Google revocation failed (${response.status})`)
}
