import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { SessionUser } from '@/lib/api/use-session'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import {
  AccountSection,
  ConnectionsSection,
  PlanSection,
  PreferencesSection,
  ProfileSection,
  SecuritySection,
} from '@/components/settings/settings-sections'

type Mutation = {
  mutate: ReturnType<typeof vi.fn>
  isPending: boolean
  isError: boolean
  isSuccess: boolean
  error: unknown
}

function mutation(): Mutation {
  return {
    mutate: vi.fn(),
    isPending: false,
    isError: false,
    isSuccess: false,
    error: null,
  }
}

const hooks = {
  rename: mutation(),
  uploadAvatar: mutation(),
  removeAvatar: mutation(),
  resend: mutation(),
  verify: mutation(),
  carryOver: mutation(),
  reminders: mutation(),
  timezone: mutation(),
  changePassword: mutation(),
  signOut: mutation(),
  deleteAccount: mutation(),
  cancel: mutation(),
}
const useSession = vi.fn()
const useSubscription = vi.fn()
const resizeImageToSquare = vi.fn()
const browserTimeZone = vi.fn()

vi.mock('@/lib/api/use-account', () => ({
  useRenameUser: () => hooks.rename,
  useUploadAvatar: () => hooks.uploadAvatar,
  useRemoveAvatar: () => hooks.removeAvatar,
  useSetCarryOverMode: () => hooks.carryOver,
  useSetReminderPreferences: () => hooks.reminders,
  useSetTimezone: () => hooks.timezone,
  useChangePassword: () => hooks.changePassword,
  useSignOut: () => hooks.signOut,
  useDeleteAccount: () => hooks.deleteAccount,
}))
vi.mock('@/lib/api/use-auth', () => ({
  useResendCode: () => hooks.resend,
  useVerifyEmail: () => hooks.verify,
}))
vi.mock('@/lib/api/use-subscription', () => ({
  useSubscription: (enabled: boolean) => useSubscription(enabled),
  useCancelSubscription: () => hooks.cancel,
}))
vi.mock('@/lib/api/use-session', () => ({ useSession: () => useSession() }))
vi.mock('@/lib/api/image', () => ({
  resizeImageToSquare: (file: File) => resizeImageToSquare(file),
}))
vi.mock('@/lib/api/dates', () => ({ browserTimeZone: () => browserTimeZone() }))
vi.mock('@/components/connections/connections-panel', () => ({
  ConnectionsPanel: () => <p>connections panel</p>,
}))
vi.mock('@/components/settings/account-activity-card', () => ({
  AccountActivityCard: () => <p>activity card</p>,
}))
vi.mock('@/components/settings/assistant-memory-card', () => ({
  AssistantMemoryCard: () => <p>memory card</p>,
}))

const en = getMessages('en')

const USER = {
  displayName: 'Ana',
  email: 'ana@example.com',
  avatarUrl: null,
  isEmailVerified: false,
  carryOverMode: 'manual',
  reminderEmail: true,
  reminderWhatsapp: false,
  timezone: 'America/Sao_Paulo',
} as unknown as SessionUser

function renderIn(node: React.ReactNode) {
  return render(
    <MessagesProvider locale="en" messages={en}>
      {node}
    </MessagesProvider>,
  )
}

const button = (name: string) => screen.getByRole('button', { name })
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(() => {
  vi.resetAllMocks()
  for (const key of Object.keys(hooks) as (keyof typeof hooks)[]) {
    hooks[key] = mutation()
  }
})

describe('ProfileSection', () => {
  it('renames only to a new, non-empty name', () => {
    renderIn(<ProfileSection user={USER} />)

    expect(button(en.auth.rename)).toBeDisabled()
    type(en.auth.displayName, '   ')
    expect(button(en.auth.rename)).toBeDisabled()
    type(en.auth.displayName, ' Ana Lima ')
    fireEvent.click(button(en.auth.rename))

    expect(hooks.rename.mutate).toHaveBeenCalledWith({
      displayName: 'Ana Lima',
    })
  })

  it('says the name was saved, and holds the button while saving', () => {
    hooks.rename.isSuccess = true
    hooks.rename.isPending = true
    renderIn(<ProfileSection user={USER} />)

    type(en.auth.displayName, 'Bia')
    expect(button(en.auth.saved)).toBeDisabled()
  })

  it('uploads a resized photo, and reports one that cannot be read', async () => {
    resizeImageToSquare
      .mockResolvedValueOnce('blob')
      .mockRejectedValueOnce(new Error('bad'))
    const { container } = renderIn(<ProfileSection user={USER} />)
    const input = container.querySelector(
      'input[type=file]',
    ) as HTMLInputElement
    const click = vi.spyOn(input, 'click')
    const photo = new File(['x'], 'me.png', { type: 'image/png' })

    fireEvent.click(button(en.auth.changePhoto))
    expect(click).toHaveBeenCalled()

    fireEvent.change(input, { target: { files: [photo] } })
    await waitFor(() =>
      expect(hooks.uploadAvatar.mutate).toHaveBeenCalledWith('blob'),
    )

    fireEvent.change(input, { target: { files: [photo] } })
    expect(await screen.findByText(en.common.error)).toBeVisible()

    fireEvent.change(input, { target: { files: [] } })
    expect(resizeImageToSquare).toHaveBeenCalledTimes(2)
  })

  it('shows an upload that failed on the server', () => {
    hooks.uploadAvatar.isError = true
    renderIn(<ProfileSection user={USER} />)

    expect(screen.getByText(en.common.error)).toBeVisible()
  })

  it('removes a photo only when there is one', () => {
    const { unmount } = renderIn(<ProfileSection user={USER} />)
    expect(
      screen.queryByRole('button', { name: en.auth.removePhoto }),
    ).toBeNull()
    unmount()

    renderIn(
      <ProfileSection user={{ ...USER, avatarUrl: 'https://cdn/me.png' }} />,
    )
    fireEvent.click(button(en.auth.removePhoto))
    expect(hooks.removeAvatar.mutate).toHaveBeenCalled()
  })

  it('verifies the email with a six digit code sent on request', () => {
    hooks.verify.mutate.mockImplementation((_, options) => options.onSuccess())
    renderIn(<ProfileSection user={USER} />)

    fireEvent.click(button(en.auth.verifyEmail))
    expect(hooks.resend.mutate).toHaveBeenCalled()
    expect(button(en.auth.verify)).toBeDisabled()
    type(en.auth.code, ' 123456 ')
    fireEvent.click(button(en.auth.verify))

    expect(hooks.verify.mutate).toHaveBeenCalledWith(
      { code: '123456' },
      expect.any(Object),
    )
    expect(screen.queryByLabelText(en.auth.code)).toBeNull()
  })

  it.each([
    [new Error('Code expired'), 'Code expired'],
    ['nope', en.common.error],
  ])('shows why a code was refused (%s)', (error, text) => {
    hooks.verify.isError = true
    hooks.verify.error = error
    renderIn(<ProfileSection user={USER} />)

    fireEvent.click(button(en.auth.verifyEmail))

    expect(screen.getByText(text)).toBeVisible()
  })

  it('marks a verified email', () => {
    renderIn(<ProfileSection user={{ ...USER, isEmailVerified: true }} />)

    expect(screen.getByText(en.auth.verified)).toBeVisible()
    expect(
      screen.queryByRole('button', { name: en.auth.verifyEmail }),
    ).toBeNull()
  })
})

describe('ConnectionsSection', () => {
  it('is the connections panel', () => {
    renderIn(<ConnectionsSection />)

    expect(screen.getByText('connections panel')).toBeVisible()
  })
})

describe('PreferencesSection', () => {
  it('saves the carry-over mode and each reminder channel', () => {
    browserTimeZone.mockReturnValue('America/Sao_Paulo')
    renderIn(<PreferencesSection user={USER} />)

    fireEvent.click(button(en.carryOver.modeAuto))
    fireEvent.click(screen.getByRole('switch', { name: en.reminders.email }))
    fireEvent.click(screen.getByRole('switch', { name: en.reminders.whatsapp }))

    expect(hooks.carryOver.mutate).toHaveBeenCalledWith('auto')
    expect(hooks.reminders.mutate.mock.calls).toEqual([
      [{ email: false }],
      [{ whatsapp: true }],
    ])
    expect(screen.getByText('memory card')).toBeVisible()
  })

  it('lists the zones, picks one, and offers the device zone when it differs', () => {
    browserTimeZone.mockReturnValue('Europe/Lisbon')
    renderIn(<PreferencesSection user={USER} />)

    const select = screen.getByRole('combobox', {
      name: en.timezone.settingLabel,
    })
    expect(select).toHaveValue('America/Sao_Paulo')
    expect(
      screen.getByRole('option', { name: 'America/Sao Paulo' }),
    ).toBeTruthy()
    fireEvent.change(select, { target: { value: 'UTC' } })
    fireEvent.click(button(en.timezone.useDetected))

    expect(hooks.timezone.mutate.mock.calls).toEqual([
      ['UTC'],
      ['Europe/Lisbon'],
    ])
  })

  it('keeps a saved zone the runtime does not list, and works without the zone list', () => {
    const supported = Intl.supportedValuesOf
    Object.assign(Intl, { supportedValuesOf: undefined })
    browserTimeZone.mockReturnValue('Mars/Base')
    try {
      renderIn(<PreferencesSection user={{ ...USER, timezone: 'Mars/Base' }} />)
    } finally {
      Object.assign(Intl, { supportedValuesOf: supported })
    }

    expect(
      screen.getAllByRole('option').map(option => option.textContent),
    ).toEqual(['Mars/Base', 'UTC'])
    expect(
      screen.queryByRole('button', { name: en.timezone.useDetected }),
    ).toBeNull()
  })
})

describe('SecuritySection', () => {
  it('changes the password and clears the form once saved', () => {
    hooks.changePassword.mutate.mockImplementation((_, options) =>
      options.onSuccess(),
    )
    renderIn(<SecuritySection />)

    expect(button(en.auth.changePassword)).toBeDisabled()
    type(en.auth.currentPassword, 'old-secret')
    type(en.auth.newPassword, 'short')
    expect(button(en.auth.changePassword)).toBeDisabled()
    type(en.auth.newPassword, 'long-enough')
    fireEvent.click(button(en.auth.changePassword))

    expect(hooks.changePassword.mutate).toHaveBeenCalledWith(
      { currentPassword: 'old-secret', newPassword: 'long-enough' },
      expect.any(Object),
    )
    expect(screen.getByLabelText(en.auth.currentPassword)).toHaveValue('')
    expect(screen.getByText('activity card')).toBeVisible()
  })

  it('shows a refusal and a success', () => {
    hooks.changePassword.isError = true
    hooks.changePassword.error = new Error('Wrong password')
    hooks.changePassword.isSuccess = true
    renderIn(<SecuritySection />)

    expect(screen.getByText('Wrong password')).toBeVisible()
    expect(button(en.auth.saved)).toBeVisible()
  })
})

describe('PlanSection', () => {
  const plan = (name: string, subscription: unknown) => {
    useSession.mockReturnValue({ data: { plan: name } })
    useSubscription.mockReturnValue({ data: { subscription } })
  }

  it('describes the free plan and points to the plans', () => {
    useSession.mockReturnValue({ data: undefined })
    useSubscription.mockReturnValue({ data: undefined })
    renderIn(<PlanSection />)

    expect(useSubscription).toHaveBeenCalledWith(false)
    expect(screen.getByText(en.billing.freeDesc)).toBeVisible()
    expect(
      screen.getByRole('link', { name: en.billing.seePlans }),
    ).toHaveAttribute('href', '/settings/billing')
    expect(screen.queryByText(en.billing.cancelConfirm)).toBeNull()
  })

  it('cancels a paid plan after a confirmation', () => {
    plan('pro', {
      status: 'active',
      cancelAtPeriodEnd: false,
      currentPeriodEnd: '2027-01-05T00:00:00.000Z',
    })
    renderIn(<PlanSection />)

    expect(useSubscription).toHaveBeenCalledWith(true)
    expect(
      screen.getByRole('link', { name: en.billing.changePlan }),
    ).toBeVisible()
    fireEvent.click(button(en.billing.cancelPlan))
    fireEvent.click(button(en.auth.cancel))
    expect(hooks.cancel.mutate).not.toHaveBeenCalled()

    fireEvent.click(button(en.billing.cancelPlan))
    fireEvent.click(button(en.billing.cancelPlan))
    expect(hooks.cancel.mutate).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: en.auth.cancel })).toBeNull()
  })

  it.each([
    ['not renewing', { status: 'active', cancelAtPeriodEnd: true }],
    ['canceled', { status: 'canceled', cancelAtPeriodEnd: false }],
  ])('offers no cancel for a plan already %s', (_, subscription) => {
    plan('premium', { ...subscription, currentPeriodEnd: null })
    renderIn(<PlanSection />)

    expect(screen.queryByText(en.billing.cancelConfirm)).toBeNull()
  })

  it('offers no cancel before the subscription loads', () => {
    plan('pro', null)
    renderIn(<PlanSection />)

    expect(screen.queryByText(en.billing.cancelConfirm)).toBeNull()
  })
})

describe('AccountSection', () => {
  it('links the export and signs out here or everywhere', () => {
    const onSignedOut = vi.fn()
    renderIn(<AccountSection onSignedOut={onSignedOut} />)

    expect(
      screen.getByRole('link', { name: en.auth.exportData }),
    ).toHaveAttribute('href', '/api/v1/account/export')
    fireEvent.click(button(en.auth.signOut))
    fireEvent.click(button(en.auth.signOutEverywhere))

    expect(hooks.signOut.mutate.mock.calls).toEqual([
      ['device', { onSuccess: onSignedOut }],
      ['all', { onSuccess: onSignedOut }],
    ])
  })

  it('deletes the account only after a confirmation', () => {
    const onSignedOut = vi.fn()
    renderIn(<AccountSection onSignedOut={onSignedOut} />)

    fireEvent.click(button(en.auth.deleteAccount))
    fireEvent.click(button(en.auth.cancel))
    expect(hooks.deleteAccount.mutate).not.toHaveBeenCalled()

    fireEvent.click(button(en.auth.deleteAccount))
    fireEvent.click(button(en.auth.confirmDelete))
    expect(hooks.deleteAccount.mutate).toHaveBeenCalledWith(undefined, {
      onSuccess: onSignedOut,
    })
  })
})
