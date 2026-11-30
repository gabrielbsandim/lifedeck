'use client'

import { useState, type FormEvent } from 'react'
import { Button, Dialog, PasswordField, TextField } from '@lifedeck/ui'
import { useI18n } from '@/lib/i18n/messages-provider'
import {
  useRegister,
  useRequestPasswordReset,
  useResendCode,
  useResetPassword,
  useSignIn,
  useVerifyEmail,
} from '@/lib/api/use-auth'

type Mode = 'register' | 'signin'
type Step = 'credentials' | 'verify' | 'forgot' | 'reset'

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

export function AuthDialog({
  open,
  onClose,
  initialMode = 'register',
}: {
  open: boolean
  onClose: () => void
  initialMode?: Mode
}) {
  const { messages } = useI18n()
  const [mode, setMode] = useState<Mode>(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [step, setStep] = useState<Step>('credentials')
  const [code, setCode] = useState('')

  const register = useRegister()
  const signIn = useSignIn()
  const verify = useVerifyEmail()
  const resend = useResendCode()
  const requestReset = useRequestPasswordReset()
  const reset = useResetPassword()

  function close() {
    setStep('credentials')
    setPassword('')
    setCode('')
    onClose()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (mode === 'register') {
      register.mutate(
        { email: email.trim(), password },
        { onSuccess: () => setStep('verify') },
      )
    } else {
      signIn.mutate({ email: email.trim(), password }, { onSuccess: close })
    }
  }

  function submitCode(event: FormEvent) {
    event.preventDefault()
    verify.mutate({ code: code.trim() }, { onSuccess: close })
  }

  function submitForgot(event: FormEvent) {
    event.preventDefault()
    requestReset.mutate(
      { email: email.trim() },
      {
        onSuccess: () => {
          setPassword('')
          setStep('reset')
        },
      },
    )
  }

  function submitReset(event: FormEvent) {
    event.preventDefault()
    reset.mutate(
      { email: email.trim(), code: code.trim(), newPassword: password },
      { onSuccess: close },
    )
  }

  function titleFor(current: Step): string {
    switch (current) {
      case 'verify':
        return messages.auth.verifyTitle
      case 'forgot':
        return messages.auth.forgotTitle
      case 'reset':
        return messages.auth.resetTitle
      default:
        return mode === 'register'
          ? messages.auth.createAccount
          : messages.auth.signIn
    }
  }

  return (
    <Dialog open={open} onClose={close} title={titleFor(step)}>
      {step === 'forgot' && (
        <form onSubmit={submitForgot} className="flex flex-col gap-3">
          <p className="text-ink-500 text-sm">{messages.auth.forgotSubtitle}</p>
          <TextField
            type="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            label={messages.auth.email}
            placeholder={messages.auth.emailPlaceholder}
            autoComplete="email"
            autoFocus
          />
          {requestReset.isError && (
            <p className="text-danger text-sm">
              {errorText(requestReset.error, messages.common.error)}
            </p>
          )}
          <Button
            type="submit"
            isLoading={requestReset.isPending}
            disabled={!email.trim()}
          >
            {messages.auth.sendResetCode}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setStep('credentials')}
          >
            {messages.auth.backToSignIn}
          </Button>
        </form>
      )}
      {step === 'reset' && (
        <form onSubmit={submitReset} className="flex flex-col gap-3">
          <p className="text-ink-500 text-sm">{messages.auth.resetSubtitle}</p>
          <TextField
            value={code}
            onChange={event => setCode(event.target.value)}
            label={messages.auth.code}
            inputMode="numeric"
            maxLength={6}
            placeholder="123456"
            autoComplete="one-time-code"
            autoFocus
          />
          <PasswordField
            value={password}
            onChange={event => setPassword(event.target.value)}
            label={messages.auth.newPassword}
            showLabel={messages.auth.showPassword}
            hideLabel={messages.auth.hidePassword}
            autoComplete="new-password"
          />
          {reset.isError && (
            <p className="text-danger text-sm">
              {errorText(reset.error, messages.common.error)}
            </p>
          )}
          <Button
            type="submit"
            isLoading={reset.isPending}
            disabled={code.trim().length !== 6 || !password}
          >
            {messages.auth.resetPassword}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => requestReset.mutate({ email: email.trim() })}
            isLoading={requestReset.isPending}
          >
            {requestReset.isSuccess
              ? messages.auth.resent
              : messages.auth.resend}
          </Button>
        </form>
      )}
      {step === 'verify' && (
        <form onSubmit={submitCode} className="flex flex-col gap-3">
          <p className="text-ink-500 text-sm">{messages.auth.verifySubtitle}</p>
          <TextField
            value={code}
            onChange={event => setCode(event.target.value)}
            label={messages.auth.code}
            inputMode="numeric"
            maxLength={6}
            placeholder="123456"
            autoFocus
          />
          {verify.isError && (
            <p className="text-danger text-sm">
              {errorText(verify.error, messages.common.error)}
            </p>
          )}
          <Button
            type="submit"
            isLoading={verify.isPending}
            disabled={code.trim().length !== 6}
          >
            {messages.auth.verify}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => resend.mutate()}
            isLoading={resend.isPending}
          >
            {resend.isSuccess ? messages.auth.resent : messages.auth.resend}
          </Button>
        </form>
      )}
      {step === 'credentials' && (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <p className="text-ink-500 text-sm">
            {mode === 'register'
              ? messages.auth.createAccountSubtitle
              : messages.auth.signInSubtitle}
          </p>
          <TextField
            type="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            label={messages.auth.email}
            placeholder={messages.auth.emailPlaceholder}
            autoComplete="email"
            autoFocus
          />
          <PasswordField
            value={password}
            onChange={event => setPassword(event.target.value)}
            label={messages.auth.password}
            showLabel={messages.auth.showPassword}
            hideLabel={messages.auth.hidePassword}
            autoComplete={
              mode === 'register' ? 'new-password' : 'current-password'
            }
          />
          {(register.isError || signIn.isError) && (
            <p className="text-danger text-sm">
              {errorText(register.error ?? signIn.error, messages.common.error)}
            </p>
          )}
          {mode === 'signin' && (
            <button
              type="button"
              onClick={() => setStep('forgot')}
              className="text-brand-accent hover:text-brand-accent-strong self-start text-sm font-medium"
            >
              {messages.auth.forgotPassword}
            </button>
          )}
          <Button
            type="submit"
            isLoading={register.isPending || signIn.isPending}
            disabled={!email.trim() || !password}
          >
            {mode === 'register'
              ? messages.auth.register
              : messages.auth.signIn}
          </Button>
          <a
            href="/api/v1/auth/google"
            className="border-line text-ink-700 hover:bg-bg bg-surface flex h-11 items-center justify-center gap-3 rounded-xl border text-sm font-medium transition"
          >
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
            {messages.auth.continueWithGoogle}
          </a>
          <button
            type="button"
            onClick={() => setMode(mode === 'register' ? 'signin' : 'register')}
            className="text-brand-accent hover:text-brand-accent-strong text-sm font-medium"
          >
            {mode === 'register'
              ? messages.auth.haveAccount
              : messages.auth.noAccount}
          </button>
        </form>
      )}
    </Dialog>
  )
}
