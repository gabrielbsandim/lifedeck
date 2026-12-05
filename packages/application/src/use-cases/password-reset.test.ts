import { describe, expect, it, vi } from 'vitest'
import { MAX_CODE_ATTEMPTS, User, asEntityId } from '@lifedeck/domain'
import { makeRequestPasswordReset } from '@/use-cases/request-password-reset'
import { makeConfirmPasswordReset } from '@/use-cases/confirm-password-reset'
import { InMemoryUserRepository } from '@/testing/in-memory-user-repository'
import { InMemoryEmailVerificationRepository } from '@/testing/in-memory-email-verification-repository'
import { InMemorySessionRevocationStore } from '@/testing/in-memory-session-revocation-store'
import { FakePasswordHasher } from '@/testing/fake-password-hasher'
import { FakeEmailSender } from '@/testing/fake-email-sender'
import { FakeCodeGenerator } from '@/testing/fake-code-generator'
import { FakeUnitOfWork, ID, SequentialIdGenerator } from '@/testing/fakes'

const NOW = new Date('2026-06-22T10:00:00.000Z')
const MINUTE = 60_000

async function setup() {
  const users = new InMemoryUserRepository()
  const emailVerifications = new InMemoryEmailVerificationRepository()
  const hasher = new FakePasswordHasher()
  const emailSender = new FakeEmailSender()
  const sessions = new InMemorySessionRevocationStore()
  const time = { current: NOW }
  const clock = { now: () => time.current }
  return {
    users,
    emailVerifications,
    hasher,
    emailSender,
    sessions,
    time,
    requestPasswordReset: makeRequestPasswordReset({
      users,
      emailVerifications,
      hasher,
      codes: new FakeCodeGenerator('123456'),
      emailSender,
      ids: new SequentialIdGenerator([ID.verification, ID.list]),
      clock,
      unitOfWork: new FakeUnitOfWork(),
    }),
    confirmPasswordReset: makeConfirmPasswordReset({
      users,
      emailVerifications,
      hasher,
      sessions,
      clock,
    }),
  }
}

type Context = Awaited<ReturnType<typeof setup>>

async function saveAccount(
  ctx: Context,
  options: { password: string | null; verified: boolean } = {
    password: 'oldpassword',
    verified: true,
  },
) {
  const user = User.createGuest({
    id: ID.user,
    displayName: 'Gabriel',
    locale: 'en',
    createdAt: NOW,
  })
  user.register({
    email: 'gab@example.com',
    passwordHash: options.password
      ? await ctx.hasher.hash(options.password)
      : null,
    emailVerifiedAt: options.verified ? NOW : null,
  })
  await ctx.users.save(user)
}

async function saveGuest(ctx: Context) {
  await ctx.users.save(
    User.createGuest({
      id: ID.user,
      displayName: 'Guest',
      locale: 'en',
      createdAt: NOW,
    }),
  )
}

describe('requestPasswordReset', () => {
  it('stores a hashed code that expires in 15 minutes and emails it', async () => {
    const ctx = await setup()
    await saveAccount(ctx)

    await ctx.requestPasswordReset({ email: ' Gab@Example.com ' }, 'pt')

    expect(ctx.emailSender.resets).toEqual([
      { to: 'gab@example.com', code: '123456', locale: 'pt' },
    ])
    const stored = await ctx.emailVerifications.findByUserId(
      asEntityId(ID.user),
    )
    expect(stored?.codeHash).not.toBe('123456')
    expect(stored?.isExpired(new Date(NOW.getTime() + 14 * MINUTE))).toBe(false)
    expect(stored?.isExpired(new Date(NOW.getTime() + 16 * MINUTE))).toBe(true)
  })

  it('replaces the previous pending code and defaults to English', async () => {
    const ctx = await setup()
    await saveAccount(ctx)
    await ctx.requestPasswordReset({ email: 'gab@example.com' })
    await ctx.requestPasswordReset({ email: 'gab@example.com' })
    expect(ctx.emailSender.resets).toHaveLength(2)
    expect(ctx.emailSender.resets[0]?.locale).toBe('en')
  })

  it('does nothing for an unknown email', async () => {
    const ctx = await setup()
    await expect(
      ctx.requestPasswordReset({ email: 'nobody@example.com' }),
    ).resolves.toBeUndefined()
    expect(ctx.emailSender.resets).toEqual([])
  })

  it('does nothing for a guest', async () => {
    const ctx = await setup()
    await saveGuest(ctx)
    await ctx.requestPasswordReset({ email: 'gab@example.com' })
    expect(ctx.emailSender.resets).toEqual([])
  })

  it('rejects a malformed email', async () => {
    const ctx = await setup()
    await expect(ctx.requestPasswordReset({ email: 'nope' })).rejects.toThrow()
  })
})

describe('confirmPasswordReset', () => {
  const input = {
    email: 'gab@example.com',
    code: '123456',
    newPassword: 'brandnewpass',
  }

  async function requested(options?: Parameters<typeof saveAccount>[1]) {
    const ctx = await setup()
    await saveAccount(ctx, options)
    await ctx.requestPasswordReset({ email: 'gab@example.com' })
    return ctx
  }

  it('sets the password, revokes sessions and consumes the code', async () => {
    const ctx = await requested()

    const view = await ctx.confirmPasswordReset(input)

    expect(view.email).toBe('gab@example.com')
    const user = await ctx.users.findById(asEntityId(ID.user))
    expect(
      await ctx.hasher.verify('brandnewpass', user?.passwordHash ?? ''),
    ).toBe(true)
    expect(await ctx.sessions.validFrom(asEntityId(ID.user))).toEqual(NOW)
    expect(
      await ctx.emailVerifications.findByUserId(asEntityId(ID.user)),
    ).toBeNull()
    await expect(ctx.confirmPasswordReset(input)).rejects.toThrow(
      'invalid or has expired',
    )
  })

  it('lets a Google-only account set a password', async () => {
    const ctx = await requested({ password: null, verified: true })
    await ctx.confirmPasswordReset(input)
    const user = await ctx.users.findById(asEntityId(ID.user))
    expect(user?.passwordHash).not.toBeNull()
  })

  it('verifies an unverified email, since the code reached the inbox', async () => {
    const ctx = await requested({ password: 'oldpassword', verified: false })
    const view = await ctx.confirmPasswordReset(input)
    expect(view.isEmailVerified).toBe(true)
  })

  it('rejects a wrong code and keeps the pending one usable', async () => {
    const ctx = await requested()
    await expect(
      ctx.confirmPasswordReset({ ...input, code: '000000' }),
    ).rejects.toThrow('invalid or has expired')
    expect(await ctx.sessions.validFrom(asEntityId(ID.user))).toBeNull()
    await expect(ctx.confirmPasswordReset(input)).resolves.toBeDefined()
  })

  it('kills the code after five wrong attempts, even for the right one', async () => {
    const ctx = await requested()
    const save = vi.spyOn(ctx.emailVerifications, 'save')
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
      await expect(
        ctx.confirmPasswordReset({ ...input, code: '000000' }),
      ).rejects.toThrow('invalid or has expired')
    }
    expect(save).toHaveBeenCalledTimes(MAX_CODE_ATTEMPTS)

    await expect(ctx.confirmPasswordReset(input)).rejects.toThrow(
      'invalid or has expired',
    )
    expect(await ctx.sessions.validFrom(asEntityId(ID.user))).toBeNull()
  })

  it('gives a newly requested code a fresh set of attempts', async () => {
    const ctx = await requested()
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
      await expect(
        ctx.confirmPasswordReset({ ...input, code: '000000' }),
      ).rejects.toThrow()
    }

    await ctx.requestPasswordReset({ email: 'gab@example.com' })

    await expect(ctx.confirmPasswordReset(input)).resolves.toBeDefined()
  })

  it('rejects an expired code', async () => {
    const ctx = await requested()
    ctx.time.current = new Date(NOW.getTime() + 16 * MINUTE)
    await expect(ctx.confirmPasswordReset(input)).rejects.toThrow(
      'invalid or has expired',
    )
  })

  it('answers the same for an unknown email and for no pending code', async () => {
    const ctx = await setup()
    await saveAccount(ctx)
    await expect(
      ctx.confirmPasswordReset({ ...input, email: 'nobody@example.com' }),
    ).rejects.toThrow('invalid or has expired')
    await expect(ctx.confirmPasswordReset(input)).rejects.toThrow(
      'invalid or has expired',
    )
  })

  it('rejects a guest', async () => {
    const ctx = await setup()
    await saveGuest(ctx)
    await expect(ctx.confirmPasswordReset(input)).rejects.toThrow(
      'invalid or has expired',
    )
  })

  it('rejects a short password', async () => {
    const ctx = await requested()
    await expect(
      ctx.confirmPasswordReset({ ...input, newPassword: 'short' }),
    ).rejects.toThrow()
  })
})
