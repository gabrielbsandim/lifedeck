import { describe, expect, it, vi } from 'vitest'
import { asEntityId } from '@lifedeck/domain'
import type { AuditEvent } from '@/ports/audit-log'
import { failureReason, makeAudited } from '@/shared/audited'

const EVENT_ID = '3f000000-0000-4000-8000-0000000000e1'
const NOW = new Date('2026-12-05T12:00:00.000Z')

function setup(record = vi.fn(async (_event: AuditEvent) => {})) {
  const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn() }
  const audited = makeAudited({
    auditLog: { record },
    ids: { generate: () => asEntityId(EVENT_ID) },
    clock: { now: () => NOW },
    logger,
  })
  return { audited, record, logger }
}

describe('audited', () => {
  it('records the action once the use case succeeds, and returns its result', async () => {
    const { audited, record } = setup()
    const createKey = audited(
      'api_key.created',
      (key, [userId]) => ({
        userId,
        metadata: { keyId: key.id },
      }),
      async (_userId: string) => ({ id: 'key-1' }),
    )

    await expect(createKey('user-1')).resolves.toEqual({ id: 'key-1' })
    expect(record).toHaveBeenCalledWith({
      id: EVENT_ID,
      action: 'api_key.created',
      userId: 'user-1',
      metadata: { keyId: 'key-1' },
      occurredAt: NOW,
    })
  })

  it('records nothing when the use case fails', async () => {
    const { audited, record } = setup()
    const signIn = audited(
      'auth.signed_in',
      () => ({ userId: null }),
      async () => {
        throw new Error('wrong password')
      },
    )

    await expect(signIn()).rejects.toThrow('wrong password')
    expect(record).not.toHaveBeenCalled()
  })

  it('keeps the result and logs when the audit write fails', async () => {
    const { audited, logger } = setup(
      vi.fn(async () => {
        throw new Error('database is down')
      }),
    )
    const deleteAccount = audited(
      'account.deleted',
      (_result, [userId]) => ({ userId }),
      async (_userId: string) => {},
    )

    await expect(deleteAccount('user-1')).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledWith('audit write failed', {
      action: 'account.deleted',
      error: 'Error: database is down',
    })
  })

  it('records the named failure and still throws', async () => {
    const { audited, record } = setup()
    const failed = Object.assign(new Error('Invalid email or password.'), {
      code: 'VALIDATION_ERROR',
    })
    const signIn = audited(
      'auth.signed_in',
      () => ({ userId: 'user-1' }),
      async (_email: string) => {
        throw failed
      },
      {
        action: 'auth.sign_in_failed',
        subjectOf: (_args, error) => ({
          userId: null,
          metadata: { reason: failureReason(error) },
        }),
      },
    )

    await expect(signIn('me@lifedeck.test')).rejects.toBe(failed)
    expect(record).toHaveBeenCalledTimes(1)
    expect(record).toHaveBeenCalledWith({
      id: EVENT_ID,
      action: 'auth.sign_in_failed',
      userId: null,
      metadata: { reason: 'VALIDATION_ERROR' },
      occurredAt: NOW,
    })
  })

  it('records an event on its own', async () => {
    const { audited, record } = setup()

    await audited.record('access.denied', { userId: 'user-1' })

    expect(record).toHaveBeenCalledWith({
      id: EVENT_ID,
      action: 'access.denied',
      userId: 'user-1',
      occurredAt: NOW,
    })
  })

  it('reads an error without a code as unexpected', () => {
    expect(failureReason(new Error('boom'))).toBe('UNEXPECTED')
    expect(failureReason(null)).toBe('UNEXPECTED')
  })
})
