import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { createWrapper } from '@/lib/api/test-utils'
import { CheckoutDialog } from '@/components/billing/checkout-dialog'

const apiRequest = vi.fn()

vi.mock('@/lib/api/client', async original => ({
  ...(await original<object>()),
  apiRequest: (path: string, init?: RequestInit) => apiRequest(path, init),
}))

const t = getMessages('en').billing

type Props = Partial<Parameters<typeof CheckoutDialog>[0]>

function renderDialog(props: Props = {}) {
  const onClose = props.onClose ?? vi.fn()
  const { Wrapper, queryClient } = createWrapper()
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  render(
    <Wrapper>
      <MessagesProvider locale="en" messages={getMessages('en')}>
        <CheckoutDialog
          plan="pro"
          interval="monthly"
          market="BR"
          currency="BRL"
          trial={false}
          {...props}
          onClose={onClose}
        />
      </MessagesProvider>
    </Wrapper>,
  )
  return { onClose, invalidate }
}

function respond(routes: Record<string, unknown>) {
  apiRequest.mockImplementation(async (path: string) => {
    if (!(path in routes)) {
      throw new Error(`unexpected ${path}`)
    }
    const value = routes[path]
    if (value instanceof Error) {
      throw value
    }
    return value
  })
}

function bodyOf(path: string) {
  const call = apiRequest.mock.calls.find(([p]) => p === path)
  return JSON.parse(String(call?.[1]?.body))
}

function type(label: string, value: string, index = 0) {
  fireEvent.change(screen.getAllByLabelText(label)[index]!, {
    target: { value },
  })
}

describe('CheckoutDialog', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('closes from the scrim, the close button and Escape', () => {
    const { onClose } = renderDialog()

    for (const button of screen.getAllByRole('button', { name: t.close })) {
      fireEvent.click(button)
    }
    fireEvent.keyDown(window, { key: 'Enter' })
    fireEvent.keyDown(window, { key: 'Escape' })

    expect(onClose).toHaveBeenCalledTimes(3)
  })

  describe('outside Brazil', () => {
    it('sends the buyer to the hosted checkout', async () => {
      respond({ '/api/v1/billing/checkout': { url: '#paid' } })
      renderDialog({ market: 'INTL', currency: 'USD', interval: 'annual' })

      expect(screen.getByText(t.checkoutNote)).toBeVisible()
      expect(screen.getByText(new RegExp(t.checkoutSavings))).toBeVisible()
      fireEvent.click(screen.getByRole('button', { name: t.goToPayment }))

      await waitFor(() => expect(window.location.hash).toBe('#paid'))
      expect(bodyOf('/api/v1/billing/checkout')).toEqual({
        plan: 'pro',
        interval: 'annual',
        market: 'INTL',
      })
    })

    it('reports a checkout that could not start, and the trial terms', async () => {
      respond({ '/api/v1/billing/checkout': new Error('down') })
      renderDialog({ market: 'INTL', currency: 'USD', trial: true })

      expect(screen.getByText(t.trialNote)).toBeVisible()
      expect(screen.getByText(new RegExp(t.trialBadge))).toBeVisible()
      fireEvent.click(screen.getByRole('button', { name: t.goToPayment }))

      expect(await screen.findByText(t.error)).toBeVisible()
    })
  })

  describe('in Brazil', () => {
    it('needs a CPF before it can charge', () => {
      renderDialog()

      expect(screen.getByRole('button', { name: t.generatePix })).toBeDisabled()
      type(t.cpfLabel, '12345678909')
      expect(screen.getByRole('button', { name: t.generatePix })).toBeEnabled()
    })

    it('shows the Pix code, copies it and activates when the payment lands', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const writeText = vi.fn().mockResolvedValue(undefined)
      Object.assign(navigator, { clipboard: { writeText } })
      let status = 'pending'
      apiRequest.mockImplementation(async (path: string) => {
        if (path === '/api/v1/billing/local-checkout') {
          return { method: 'pix', encodedImage: 'QUJD', payload: 'pix-code' }
        }
        return { subscription: { status } }
      })
      const { invalidate } = renderDialog()

      type(t.cpfLabel, '12345678909')
      fireEvent.click(screen.getByRole('button', { name: t.generatePix }))

      expect(await screen.findByAltText(t.pixQrAlt)).toHaveAttribute(
        'src',
        'data:image/png;base64,QUJD',
      )
      expect(bodyOf('/api/v1/billing/local-checkout')).toEqual({
        method: 'pix',
        plan: 'pro',
        interval: 'monthly',
        cpfCnpj: '12345678909',
      })

      fireEvent.click(screen.getByRole('button', { name: t.copyCode }))
      await waitFor(() => expect(screen.getByText(t.copied)).toBeVisible())
      expect(writeText).toHaveBeenCalledWith('pix-code')
      await act(() => vi.advanceTimersByTimeAsync(2000))
      expect(screen.getByText(t.copyCode)).toBeVisible()

      status = 'active'
      await act(() => vi.advanceTimersByTimeAsync(3000))

      expect(await screen.findByText(t.activatedTitle)).toBeVisible()
      expect(invalidate).toHaveBeenCalledTimes(2)
    })

    it('keeps the Pix code on screen when the clipboard refuses', async () => {
      Object.assign(navigator, {
        clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) },
      })
      apiRequest.mockImplementation(async (path: string) =>
        path === '/api/v1/billing/local-checkout'
          ? { method: 'pix', encodedImage: 'QUJD', payload: 'pix-code' }
          : { subscription: null },
      )
      renderDialog()

      type(t.cpfLabel, '1')
      fireEvent.click(screen.getByRole('button', { name: t.generatePix }))
      fireEvent.click(await screen.findByRole('button', { name: t.copyCode }))

      await waitFor(() =>
        expect(screen.getByRole('button', { name: t.copyCode })).toBeVisible(),
      )
      expect(screen.getByText(t.awaitingPayment)).toBeVisible()
    })

    it('sends a card with its spaces stripped and waits for the charge', async () => {
      apiRequest.mockImplementation(async (path: string) =>
        path === '/api/v1/billing/local-checkout'
          ? { method: 'card' }
          : { subscription: { status: 'pending' } },
      )
      renderDialog({ interval: 'annual' })

      fireEvent.click(screen.getByRole('button', { name: t.payWithCard }))
      type(t.cpfLabel, '12345678909')
      type(t.cardHolder, 'Ana Lima')
      type(t.cardNumber, '4111 1111 1111 1111')
      type(t.cardExpiry, '12', 0)
      type(t.cardExpiry, '2030', 1)
      type(t.cardCvv, '123')
      type(t.postalCodeLabel, '01001000')
      type(t.addressNumberLabel, '10')
      fireEvent.click(screen.getByRole('button', { name: t.payNow }))

      expect(await screen.findByText(t.awaitingPayment)).toBeVisible()
      expect(bodyOf('/api/v1/billing/local-checkout')).toEqual({
        method: 'card',
        plan: 'pro',
        interval: 'annual',
        cpfCnpj: '12345678909',
        card: {
          holderName: 'Ana Lima',
          number: '4111111111111111',
          expiryMonth: '12',
          expiryYear: '2030',
          ccv: '123',
        },
        postalCode: '01001000',
        addressNumber: '10',
      })
    })

    it('passes the phone when one is typed', async () => {
      respond({ '/api/v1/billing/local-checkout': new Error('refused') })
      renderDialog()

      fireEvent.click(screen.getByRole('button', { name: t.payWithCard }))
      type(t.cpfLabel, '1')
      type(t.phoneOptional, '11999990000')
      fireEvent.click(screen.getByRole('button', { name: t.payNow }))

      expect(await screen.findByText(t.error)).toBeVisible()
      expect(bodyOf('/api/v1/billing/local-checkout').phone).toBe('11999990000')
    })

    it.each([
      ['card', t.payWithCard, ''],
      ['pix', t.payWithPix, ` ${t.trialPixHint}`],
    ])(
      'starts a %s trial at once and says when it ends',
      async (_, methodLabel, hint) => {
        respond({
          '/api/v1/billing/local-checkout': {
            method: 'trial',
            endsAt: '2026-12-19T12:00:00.000Z',
          },
        })
        renderDialog({ trial: true })

        fireEvent.click(screen.getByRole('button', { name: methodLabel }))
        type(t.cpfLabel, '1')
        fireEvent.click(screen.getByRole('button', { name: t.startTrial }))

        expect(await screen.findByText(t.trialStartedTitle)).toBeVisible()
        const body =
          t.trialStartedBody
            .replace('{plan}', 'Pro')
            .replace('{date}', 'December 19') + hint
        expect(screen.getByText(body)).toBeVisible()
      },
    )
  })
})
