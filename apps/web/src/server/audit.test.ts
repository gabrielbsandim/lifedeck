// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  makeAudited,
  type AuditEvent,
  type AuditLog,
} from '@lifedeck/application'
import { asEntityId } from '@lifedeck/domain'
import { runWithRequestId } from '@/server/api/request-context'
import { auditContainer, withRequestId } from '@/server/audit'
import type { Container } from '@/server/container'

const headerId = vi.hoisted(() => ({ value: null as string | null }))

vi.mock('next/headers', () => ({
  headers: async () => {
    if (headerId.value === null) {
      throw new Error('headers() was called outside a request scope')
    }
    return new Headers({ 'x-request-id': headerId.value })
  },
}))

const NOW = new Date('2026-12-05T12:00:00.000Z')
const USER = { id: 'user-1' }

function setup() {
  const events: AuditEvent[] = []
  const log: AuditLog = {
    record: async event => {
      events.push(event)
    },
  }
  const audited = makeAudited({
    auditLog: log,
    ids: { generate: () => asEntityId('3f000000-0000-4000-8000-0000000000e1') },
    clock: { now: () => NOW },
    logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
  })
  const plain = {
    getUser: vi.fn(async () => USER),
    signInWithEmail: vi.fn(async () => USER),
    signInWithGoogle: vi.fn(async () => USER),
    signInWithApple: vi.fn(async () => USER),
    changePassword: vi.fn(async () => USER),
    confirmPasswordReset: vi.fn(async () => USER),
    createApiKey: vi.fn(async () => ({ id: 'key-1' })),
    revokeApiKey: vi.fn(async () => {}),
    exportUserData: vi.fn(async () => ({})),
    deleteUser: vi.fn(async () => {}),
    connectGoogleCalendar: vi.fn(async () => ({})),
    connectCalendarWithCredentials: vi.fn(async () => ({})),
    booking: {
      listEventTypes: vi.fn(),
      video: { connect: vi.fn(async () => {}), list: vi.fn() },
    },
  }
  const container = auditContainer(audited, plain as unknown as Container)
  return { events, plain, container }
}

describe('auditContainer', () => {
  beforeEach(() => {
    headerId.value = null
  })

  it('records every audited action with its owner and nothing secret', async () => {
    const { events, container } = setup()

    await container.signInWithEmail({ email: 'a@b.co', password: 'secret' })
    await container.signInWithGoogle('code')
    await container.signInWithApple({ identityToken: 'token' })
    await container.changePassword('user-1', { newPassword: 'secret' })
    await container.confirmPasswordReset({ code: '123456' })
    await container.createApiKey('user-1', { name: 'ci' })
    await container.revokeApiKey('user-1', 'key-1')
    await container.exportUserData('user-1', NOW)
    await container.deleteUser('user-1')
    await container.connectGoogleCalendar('user-1', 'code', 'https://r')
    await container.connectCalendarWithCredentials('user-1', {
      provider: 'apple',
      accountEmail: 'a@b.co',
      secret: 'app-password',
    })
    await container.booking.video.connect('user-1', 'zoom', 'code')

    expect(
      events.map(({ action, userId, metadata }) => [action, userId, metadata]),
    ).toEqual([
      ['auth.signed_in', 'user-1', { method: 'email' }],
      ['auth.signed_in', 'user-1', { method: 'google' }],
      ['auth.signed_in', 'user-1', { method: 'apple' }],
      ['auth.password_changed', 'user-1', undefined],
      ['auth.password_reset', 'user-1', undefined],
      ['api_key.created', 'user-1', { keyId: 'key-1' }],
      ['api_key.revoked', 'user-1', { keyId: 'key-1' }],
      ['account.data_exported', 'user-1', undefined],
      ['account.deleted', 'user-1', undefined],
      ['calendar.connected', 'user-1', { provider: 'google' }],
      ['calendar.connected', 'user-1', { provider: 'apple' }],
      ['video.connected', 'user-1', { provider: 'zoom' }],
    ])
    expect(JSON.stringify(events)).not.toMatch(/secret|a@b\.co|app-password/)
  })

  it('records a failed sign-in and a failed password change by code', async () => {
    const { events, plain, container } = setup()
    const refused = Object.assign(new Error('Invalid email or password.'), {
      code: 'VALIDATION_ERROR',
    })
    plain.signInWithEmail.mockRejectedValue(refused)
    plain.signInWithGoogle.mockRejectedValue(new Error('provider is down'))
    plain.signInWithApple.mockRejectedValue(refused)
    plain.changePassword.mockRejectedValue(refused)

    await expect(
      container.signInWithEmail({ email: 'a@b.co', password: 'secret' }),
    ).rejects.toBe(refused)
    await expect(container.signInWithGoogle('code')).rejects.toThrow()
    await expect(
      container.signInWithApple({ identityToken: 'token' }),
    ).rejects.toBe(refused)
    await expect(
      container.changePassword('user-1', { newPassword: 'secret' }),
    ).rejects.toBe(refused)

    expect(
      events.map(({ action, userId, metadata }) => [action, userId, metadata]),
    ).toEqual([
      [
        'auth.sign_in_failed',
        null,
        { method: 'email', reason: 'VALIDATION_ERROR' },
      ],
      ['auth.sign_in_failed', null, { method: 'google', reason: 'UNEXPECTED' }],
      [
        'auth.sign_in_failed',
        null,
        { method: 'apple', reason: 'VALIDATION_ERROR' },
      ],
      ['auth.password_change_failed', 'user-1', { reason: 'VALIDATION_ERROR' }],
    ])
    expect(JSON.stringify(events)).not.toMatch(/secret|a@b\.co|Invalid/)
  })

  it('leaves every other member as it was', () => {
    const { plain, container } = setup()

    expect(container.getUser).toBe(plain.getUser)
    expect(container.booking.video.list).toBe(plain.booking.video.list)
    expect(Object.keys(container).sort()).toEqual(Object.keys(plain).sort())
  })
})

describe('withRequestId', () => {
  const event: AuditEvent = {
    id: 'event',
    action: 'account.deleted',
    userId: 'user-1',
    occurredAt: NOW,
  }

  beforeEach(() => {
    headerId.value = null
  })

  it('takes the id from the request context first', async () => {
    const record = vi.fn(async () => {})
    headerId.value = 'from-header'
    const request = new Request('https://lifedeck.test', {
      headers: { 'x-request-id': 'from-context' },
    })

    await runWithRequestId(request, () =>
      withRequestId({ record }).record(event),
    )

    expect(record).toHaveBeenCalledWith({ ...event, requestId: 'from-context' })
  })

  it('falls back to the header the proxy set', async () => {
    const record = vi.fn(async () => {})
    headerId.value = 'from-header'

    await withRequestId({ record }).record(event)

    expect(record).toHaveBeenCalledWith({ ...event, requestId: 'from-header' })
  })

  it('records without an id outside a request', async () => {
    const record = vi.fn(async () => {})

    await withRequestId({ record }).record(event)

    expect(record).toHaveBeenCalledWith(event)
  })
})
