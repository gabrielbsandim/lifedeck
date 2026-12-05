import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { BookingServiceInput } from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { SetupWizard } from '@/components/booking/host/setup-wizard'
import { weekdayLabels } from '@/components/recurring-task-form'

const useSlugCheck = vi.fn()
const mutation = () => ({
  mutateAsync: vi.fn().mockResolvedValue(undefined),
  isPending: false,
  error: null as unknown,
})
const hooks = {
  page: mutation(),
  service: mutation(),
  availability: mutation(),
}
const SERVICE: BookingServiceInput = {
  name: 'Typed',
  description: null,
  durationMin: 30,
  location: { kind: 'phone', url: null, address: null },
  priceLabel: null,
  requiresApproval: false,
  allowRecurring: false,
  minNoticeMin: 120,
  bufferAfterMin: 0,
}

vi.mock('@/lib/api/use-booking', () => ({
  useSlugCheck: (slug: string) => useSlugCheck(slug),
  useSaveBookingPage: () => hooks.page,
  useCreateBookingService: () => hooks.service,
  useSetAvailability: () => hooks.availability,
}))
vi.mock('@/components/booking/host/service-form', () => ({
  ServiceForm: (props: {
    onSubmit: (input: BookingServiceInput) => void
    onCancel?: () => void
  }) => (
    <div>
      <button type="button" onClick={() => props.onSubmit(SERVICE)}>
        submit service
      </button>
      <button type="button" onClick={props.onCancel}>
        cancel service
      </button>
    </div>
  ),
}))

const en = getMessages('en')
const t = en.bookingHost
const MON = weekdayLabels('en')[1]!

function availableFor(
  override: Partial<{ available: boolean; reason: string | null }> = {},
) {
  useSlugCheck.mockImplementation((slug: string) => ({
    data: {
      slug: slug.trim().toLowerCase(),
      available: true,
      reason: null,
      ...override,
    },
  }))
}

function renderWizard() {
  const onBusy = vi.fn()
  render(
    <MessagesProvider locale="en" messages={en}>
      <SetupWizard
        defaultName="Ana Souza"
        origin="https://app.test"
        onBusy={onBusy}
      />
    </MessagesProvider>,
  )
  return onBusy
}

function toHours() {
  fireEvent.click(screen.getByRole('button', { name: t.wizard.next }))
  fireEvent.click(screen.getByRole('button', { name: 'submit service' }))
}

describe('SetupWizard', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    for (const hook of Object.values(hooks)) {
      hook.mutateAsync.mockResolvedValue(undefined)
      hook.isPending = false
      hook.error = null
    }
    availableFor()
  })

  describe('step 1, the link', () => {
    it('suggests a name and a link from the account name', () => {
      renderWizard()

      expect(screen.getByLabelText(t.wizard.displayName)).toHaveValue(
        'Ana Souza',
      )
      expect(screen.getByLabelText(t.wizard.slug)).toHaveValue('ana-souza')
      expect(
        screen.getByText('https://app.test/b/ana-souza'),
      ).toBeInTheDocument()
      expect(
        screen.getByText(t.wizard.step.replace('{n}', '1')),
      ).toBeInTheDocument()
      expect(screen.getByText(t.wizard.slugAvailable)).toBeInTheDocument()
    })

    it('lowercases the link as it is typed', () => {
      renderWizard()

      fireEvent.change(screen.getByLabelText(t.wizard.slug), {
        target: { value: 'My-Page' },
      })

      expect(screen.getByLabelText(t.wizard.slug)).toHaveValue('my-page')
    })

    it('says why a link cannot be used', () => {
      availableFor({ available: false, reason: 'taken' })

      renderWizard()

      expect(screen.getByRole('alert')).toHaveTextContent(
        t.wizard.slugUnavailable.taken,
      )
      expect(screen.getByRole('button', { name: t.wizard.next })).toBeDisabled()
    })

    it('treats an unavailable link with no reason as invalid', () => {
      availableFor({ available: false, reason: null })

      renderWizard()

      expect(screen.getByRole('alert')).toHaveTextContent(
        t.wizard.slugUnavailable.invalid,
      )
    })

    it('says nothing while the check is for an older link', () => {
      useSlugCheck.mockReturnValue({
        data: { slug: 'old', available: true, reason: null },
      })

      renderWizard()

      expect(screen.queryByText(t.wizard.slugAvailable)).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: t.wizard.next })).toBeEnabled()
    })

    it('waits for the first check before allowing next', () => {
      useSlugCheck.mockReturnValue({ data: undefined })

      renderWizard()

      expect(screen.getByRole('button', { name: t.wizard.next })).toBeDisabled()
    })

    it('does not advance when the link is not available even if submitted', () => {
      availableFor({ available: false, reason: 'reserved' })
      renderWizard()

      fireEvent.submit(screen.getByRole('button', { name: t.wizard.next }))

      expect(screen.getByText(t.wizard.linkTitle)).toBeInTheDocument()
    })

    it('needs a name before next', () => {
      renderWizard()

      fireEvent.change(screen.getByLabelText(t.wizard.displayName), {
        target: { value: '  ' },
      })

      expect(screen.getByRole('button', { name: t.wizard.next })).toBeDisabled()
    })
  })

  describe('step 2, the service', () => {
    it('moves on with the service and back to the link on cancel', () => {
      renderWizard()
      fireEvent.click(screen.getByRole('button', { name: t.wizard.next }))
      expect(screen.getByText(t.wizard.serviceTitle)).toBeInTheDocument()
      expect(
        screen.getByText(t.wizard.step.replace('{n}', '2')),
      ).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'cancel service' }))
      expect(screen.getByText(t.wizard.linkTitle)).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: t.wizard.next }))
      fireEvent.click(screen.getByRole('button', { name: 'submit service' }))
      expect(screen.getByText(t.wizard.hoursTitle)).toBeInTheDocument()
    })
  })

  describe('step 3, the hours', () => {
    it('saves the page, the hours and the service in order, then releases the screen', async () => {
      const order: string[] = []
      hooks.page.mutateAsync.mockImplementation(async () => order.push('page'))
      hooks.availability.mutateAsync.mockImplementation(async () =>
        order.push('hours'),
      )
      hooks.service.mutateAsync.mockImplementation(async () =>
        order.push('service'),
      )
      const onBusy = renderWizard()
      toHours()

      fireEvent.click(screen.getByRole('button', { name: t.wizard.finish }))

      await waitFor(() => expect(onBusy).toHaveBeenCalledWith(false))
      expect(order).toEqual(['page', 'hours', 'service'])
      expect(onBusy.mock.calls).toEqual([[true], [false]])
      expect(hooks.page.mutateAsync).toHaveBeenCalledWith({
        slug: 'ana-souza',
        displayName: 'Ana Souza',
      })
      expect(hooks.service.mutateAsync).toHaveBeenCalledWith(SERVICE)
      const { weekly } = hooks.availability.mutateAsync.mock.calls[0]![0]
      expect(weekly).toHaveLength(5)
    })

    it('flags a broken day and saves nothing', () => {
      const onBusy = renderWizard()
      toHours()
      fireEvent.change(screen.getByLabelText(`${MON} ${t.hours.from}`), {
        target: { value: '18:00' },
      })

      fireEvent.click(screen.getByRole('button', { name: t.wizard.finish }))

      expect(screen.getByRole('alert')).toHaveTextContent(
        t.hours.invalidDay.replace('{day}', MON),
      )
      expect(onBusy).not.toHaveBeenCalled()
      expect(hooks.page.mutateAsync).not.toHaveBeenCalled()
    })

    it('stays on the wizard when a write fails', async () => {
      hooks.availability.mutateAsync.mockRejectedValue(new Error('nope'))
      hooks.availability.error = new Error('nope')
      const onBusy = renderWizard()
      toHours()

      fireEvent.click(screen.getByRole('button', { name: t.wizard.finish }))

      await waitFor(() =>
        expect(hooks.availability.mutateAsync).toHaveBeenCalled(),
      )
      expect(onBusy.mock.calls).toEqual([[true]])
      expect(hooks.service.mutateAsync).not.toHaveBeenCalled()
      expect(screen.getByRole('alert')).toHaveTextContent('nope')
    })

    it('goes back to the service step', () => {
      renderWizard()
      toHours()

      fireEvent.click(screen.getByRole('button', { name: t.wizard.back }))

      expect(screen.getByText(t.wizard.serviceTitle)).toBeInTheDocument()
    })

    it('shows the button as busy while a write is in flight', () => {
      hooks.service.isPending = true
      renderWizard()
      toHours()

      expect(
        screen.getByRole('button', { name: t.wizard.finish }),
      ).toBeDisabled()
    })
  })
})
