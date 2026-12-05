import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { AuthDialog } from '@/components/auth-dialog'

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

function succeeds(target: Mutation) {
  target.mutate.mockImplementation(
    (_input: unknown, options?: { onSuccess?: () => void }) =>
      options?.onSuccess?.(),
  )
}

const hooks = {
  register: mutation(),
  signIn: mutation(),
  verify: mutation(),
  resend: mutation(),
  requestReset: mutation(),
  reset: mutation(),
}

vi.mock('@/lib/api/use-auth', () => ({
  useRegister: () => hooks.register,
  useSignIn: () => hooks.signIn,
  useVerifyEmail: () => hooks.verify,
  useResendCode: () => hooks.resend,
  useRequestPasswordReset: () => hooks.requestReset,
  useResetPassword: () => hooks.reset,
}))

const t = getMessages('en').auth
const common = getMessages('en').common

function renderDialog(props: Partial<Parameters<typeof AuthDialog>[0]> = {}) {
  const onClose = props.onClose ?? vi.fn()
  render(
    <MessagesProvider locale="en" messages={getMessages('en')}>
      <AuthDialog open onClose={onClose} {...props} />
    </MessagesProvider>,
  )
  return { onClose }
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

function submit() {
  fireEvent.submit(document.querySelector('form')!)
}

describe('AuthDialog', () => {
  beforeEach(() => {
    for (const key of Object.keys(hooks) as (keyof typeof hooks)[]) {
      hooks[key] = Object.assign(hooks[key], mutation())
    }
  })

  it('renders nothing while closed', () => {
    renderDialog({ open: false })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('starts in register mode and links to Google', () => {
    renderDialog()

    expect(
      screen.getByRole('dialog', { name: t.createAccount }),
    ).toBeInTheDocument()
    expect(screen.getByText(t.createAccountSubtitle)).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: t.continueWithGoogle }),
    ).toHaveAttribute('href', '/api/v1/auth/google')
    expect(
      screen.queryByRole('button', { name: t.forgotPassword }),
    ).not.toBeInTheDocument()
  })

  it('keeps the submit button disabled until email and password are set', () => {
    renderDialog()
    const register = screen.getByRole('button', { name: t.register })

    expect(register).toBeDisabled()

    fill(t.email, 'ana@example.com')
    expect(register).toBeDisabled()

    fill(t.password, 'secret-pass')
    expect(register).toBeEnabled()
  })

  it('registers with the trimmed email and moves to code verification', () => {
    succeeds(hooks.register)
    renderDialog()

    fill(t.email, '  ana@example.com ')
    fill(t.password, 'secret-pass')
    submit()

    expect(hooks.register.mutate).toHaveBeenCalledWith(
      { email: 'ana@example.com', password: 'secret-pass' },
      expect.any(Object),
    )
    expect(
      screen.getByRole('dialog', { name: t.verifyTitle }),
    ).toBeInTheDocument()
    expect(screen.getByText(t.verifySubtitle)).toBeInTheDocument()
  })

  it('shows the API error message on a failed registration', () => {
    hooks.register.isError = true
    hooks.register.error = new Error('Email already used')

    renderDialog()

    expect(screen.getByText('Email already used')).toBeInTheDocument()
  })

  it('falls back to the generic error for a non-Error failure', () => {
    hooks.signIn.isError = true
    hooks.signIn.error = 'boom'

    renderDialog()

    expect(screen.getByText(common.error)).toBeInTheDocument()
  })

  it('switches between register and sign-in', () => {
    renderDialog()

    click(t.haveAccount)

    expect(screen.getByRole('dialog', { name: t.signIn })).toBeInTheDocument()
    expect(screen.getByText(t.signInSubtitle)).toBeInTheDocument()

    click(t.noAccount)

    expect(
      screen.getByRole('dialog', { name: t.createAccount }),
    ).toBeInTheDocument()
  })

  it('signs in and closes the dialog', () => {
    succeeds(hooks.signIn)
    const { onClose } = renderDialog({ initialMode: 'signin' })

    fill(t.email, 'ana@example.com')
    fill(t.password, 'secret-pass')
    submit()

    expect(hooks.signIn.mutate).toHaveBeenCalledWith(
      { email: 'ana@example.com', password: 'secret-pass' },
      expect.any(Object),
    )
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('verifies the email code and closes', () => {
    succeeds(hooks.register)
    succeeds(hooks.verify)
    const { onClose } = renderDialog()
    fill(t.email, 'ana@example.com')
    fill(t.password, 'secret-pass')
    submit()

    const verify = screen.getByRole('button', { name: t.verify })
    expect(verify).toBeDisabled()

    fill(t.code, ' 123456 ')
    expect(verify).toBeEnabled()
    submit()

    expect(hooks.verify.mutate).toHaveBeenCalledWith(
      { code: '123456' },
      expect.any(Object),
    )
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('resends the verification code', () => {
    succeeds(hooks.register)
    renderDialog()
    fill(t.email, 'ana@example.com')
    fill(t.password, 'secret-pass')
    submit()

    click(t.resend)

    expect(hooks.resend.mutate).toHaveBeenCalledTimes(1)
  })

  it('confirms a resent verification code and surfaces a bad code', () => {
    succeeds(hooks.register)
    hooks.resend.isSuccess = true
    hooks.verify.isError = true
    hooks.verify.error = new Error('Wrong code')
    renderDialog()
    fill(t.email, 'ana@example.com')
    fill(t.password, 'secret-pass')
    submit()

    expect(screen.getByRole('button', { name: t.resent })).toBeInTheDocument()
    expect(screen.getByText('Wrong code')).toBeInTheDocument()
  })

  it('walks through the password reset flow', () => {
    succeeds(hooks.requestReset)
    succeeds(hooks.reset)
    const { onClose } = renderDialog({ initialMode: 'signin' })

    click(t.forgotPassword)
    expect(
      screen.getByRole('dialog', { name: t.forgotTitle }),
    ).toBeInTheDocument()
    const send = screen.getByRole('button', { name: t.sendResetCode })
    expect(send).toBeDisabled()

    fill(t.email, ' ana@example.com ')
    expect(send).toBeEnabled()
    submit()

    expect(hooks.requestReset.mutate).toHaveBeenCalledWith(
      { email: 'ana@example.com' },
      expect.any(Object),
    )
    expect(
      screen.getByRole('dialog', { name: t.resetTitle }),
    ).toBeInTheDocument()
    const reset = screen.getByRole('button', { name: t.resetPassword })
    expect(reset).toBeDisabled()

    fill(t.code, '123456')
    fill(t.newPassword, 'brand-new-pass')
    expect(reset).toBeEnabled()
    submit()

    expect(hooks.reset.mutate).toHaveBeenCalledWith(
      {
        email: 'ana@example.com',
        code: '123456',
        newPassword: 'brand-new-pass',
      },
      expect.any(Object),
    )
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps reset disabled for a short code', () => {
    succeeds(hooks.requestReset)
    renderDialog({ initialMode: 'signin' })
    click(t.forgotPassword)
    fill(t.email, 'ana@example.com')
    submit()

    fill(t.code, '123')
    fill(t.newPassword, 'brand-new-pass')

    expect(screen.getByRole('button', { name: t.resetPassword })).toBeDisabled()
  })

  it('goes back to sign-in from the forgot step', () => {
    renderDialog({ initialMode: 'signin' })
    click(t.forgotPassword)

    click(t.backToSignIn)

    expect(screen.getByRole('dialog', { name: t.signIn })).toBeInTheDocument()
  })

  it('shows reset request errors on the forgot step', () => {
    hooks.requestReset.isError = true
    hooks.requestReset.error = new Error('Too many requests')
    renderDialog({ initialMode: 'signin' })

    click(t.forgotPassword)

    expect(screen.getByText('Too many requests')).toBeInTheDocument()
  })

  it('resends the reset code from the reset step and shows reset errors', () => {
    succeeds(hooks.requestReset)
    hooks.reset.isError = true
    hooks.reset.error = new Error('Code expired')
    renderDialog({ initialMode: 'signin' })
    click(t.forgotPassword)
    fill(t.email, 'ana@example.com')
    submit()
    hooks.requestReset.mutate.mockClear()

    click(t.resend)

    expect(hooks.requestReset.mutate).toHaveBeenCalledWith({
      email: 'ana@example.com',
    })
    expect(screen.getByText('Code expired')).toBeInTheDocument()
  })

  it('confirms the resent reset code', () => {
    succeeds(hooks.requestReset)
    renderDialog({ initialMode: 'signin' })
    click(t.forgotPassword)
    fill(t.email, 'ana@example.com')
    submit()
    hooks.requestReset.isSuccess = true
    fill(t.code, '1')

    expect(screen.getByRole('button', { name: t.resent })).toBeInTheDocument()
  })

  it('closes from Escape', () => {
    const { onClose } = renderDialog()

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
