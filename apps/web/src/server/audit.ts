import { headers } from 'next/headers'
import {
  failureReason,
  type AuditLog,
  type Audited,
} from '@lifedeck/application'
import { currentRequestId } from '@/server/api/request-context'
import { REQUEST_ID_HEADER } from '@/server/api/request-id'
import type { Container } from '@/server/container'

async function requestId(): Promise<string | undefined> {
  const known = currentRequestId()
  if (known) {
    return known
  }
  try {
    return (await headers()).get(REQUEST_ID_HEADER) ?? undefined
  } catch {
    // Outside a request (a cron job, a queue consumer) there are no headers.
    return undefined
  }
}

export function withRequestId(log: AuditLog): AuditLog {
  return {
    async record(event) {
      const id = await requestId()
      await log.record(id ? { ...event, requestId: id } : event)
    },
  }
}

const signedIn = (method: string) => (user: { id: string }) => ({
  userId: user.id,
  metadata: { method },
})

// Who tried is not known when a sign-in fails, and the address typed is not
// stored: the request id ties the event to the rate limiter's log line.
const signInFailed = (method: string) => ({
  action: 'auth.sign_in_failed' as const,
  subjectOf: (_args: unknown[], error: unknown) => ({
    userId: null,
    metadata: { method, reason: failureReason(error) },
  }),
})

// Every audited action, in one place. The use cases stay as they are; the
// container hands out the wrapped version.
export function auditContainer(
  audited: Audited,
  container: Container,
): Container {
  return {
    ...container,
    signInWithEmail: audited(
      'auth.signed_in',
      signedIn('email'),
      container.signInWithEmail,
      signInFailed('email'),
    ),
    signInWithGoogle: audited(
      'auth.signed_in',
      signedIn('google'),
      container.signInWithGoogle,
      signInFailed('google'),
    ),
    signInWithApple: audited(
      'auth.signed_in',
      signedIn('apple'),
      container.signInWithApple,
      signInFailed('apple'),
    ),
    changePassword: audited(
      'auth.password_changed',
      (_user, [userId]) => ({ userId }),
      container.changePassword,
      {
        action: 'auth.password_change_failed',
        subjectOf: ([userId], error) => ({
          userId,
          metadata: { reason: failureReason(error) },
        }),
      },
    ),
    confirmPasswordReset: audited(
      'auth.password_reset',
      user => ({ userId: user.id }),
      container.confirmPasswordReset,
    ),
    createApiKey: audited(
      'api_key.created',
      (key, [userId]) => ({ userId, metadata: { keyId: key.id } }),
      container.createApiKey,
    ),
    revokeApiKey: audited(
      'api_key.revoked',
      (_result, [userId, keyId]) => ({ userId, metadata: { keyId } }),
      container.revokeApiKey,
    ),
    exportUserData: audited(
      'account.data_exported',
      (_export, [userId]) => ({ userId }),
      container.exportUserData,
    ),
    deleteUser: audited(
      'account.deleted',
      (_result, [userId]) => ({ userId }),
      container.deleteUser,
    ),
    connectGoogleCalendar: audited(
      'calendar.connected',
      (_result, [userId]) => ({ userId, metadata: { provider: 'google' } }),
      container.connectGoogleCalendar,
    ),
    connectCalendarWithCredentials: audited(
      'calendar.connected',
      (_result, [userId, input]) => ({
        userId,
        metadata: { provider: input.provider },
      }),
      container.connectCalendarWithCredentials,
    ),
    booking: {
      ...container.booking,
      video: {
        ...container.booking.video,
        connect: audited(
          'video.connected',
          (_result, [userId, provider]) => ({ userId, metadata: { provider } }),
          container.booking.video.connect,
        ),
      },
    },
  }
}
