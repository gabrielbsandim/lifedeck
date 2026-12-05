import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { CalendarConnectionsManager } from '@/components/calendar/calendar-connections-manager'

type Mutation = {
  mutate: ReturnType<typeof vi.fn>
  reset: ReturnType<typeof vi.fn>
  isPending: boolean
  isError: boolean
}

const fresh = (): Mutation => ({
  mutate: vi.fn(),
  reset: vi.fn(),
  isPending: false,
  isError: false,
})

const hooks = {
  disconnect: fresh(),
  setDefault: fresh(),
  apple: fresh(),
  calcom: fresh(),
}
const useCalendarConnections = vi.fn()

vi.mock('@/lib/api/use-calendar-connections', () => ({
  useCalendarConnections: (enabled: boolean) => useCalendarConnections(enabled),
  useDisconnectCalendar: () => hooks.disconnect,
  useSetDefaultCalendar: () => hooks.setDefault,
  useConnectAppleCalendar: () => hooks.apple,
  useConnectCalcomCalendar: () => hooks.calcom,
}))

const en = getMessages('en')
const t = en.calendar
const c = t.connect

const GOOGLE = {
  id: 'g1',
  provider: 'google',
  accountEmail: 'ana@gmail.com',
  isDefault: true,
}
const APPLE = {
  id: 'a1',
  provider: 'apple',
  accountEmail: null,
  isDefault: false,
}

function manager(
  data: unknown[] | undefined,
  props: { enabled?: boolean; premium?: boolean } = {},
) {
  useCalendarConnections.mockReturnValue({ data })
  return render(
    <MessagesProvider locale="en" messages={en}>
      <CalendarConnectionsManager {...props} />
    </MessagesProvider>,
  )
}

const button = (name: string) => screen.getByRole('button', { name })
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(() => {
  vi.resetAllMocks()
  for (const key of Object.keys(hooks) as (keyof typeof hooks)[]) {
    hooks[key] = fresh()
  }
})

describe('CalendarConnectionsManager', () => {
  it('offers Google alone when nothing is connected and the plan is basic', () => {
    manager(undefined)

    expect(useCalendarConnections).toHaveBeenCalledWith(true)
    expect(
      screen.getByRole('heading', { name: t.connectedCalendars }),
    ).toBeVisible()
    expect(screen.getByRole('link', { name: t.connectGoogle })).toHaveAttribute(
      'href',
      '/api/v1/calendar/google/connect',
    )
    expect(screen.queryByRole('button', { name: c.connectApple })).toBeNull()
  })

  it('collapses to the default account and a count, then expands and folds back', () => {
    manager([APPLE, GOOGLE], { enabled: false })

    expect(useCalendarConnections).toHaveBeenCalledWith(false)
    fireEvent.click(button(`${t.connectedCalendars} ana@gmail.com +1`))

    expect(
      screen.getByRole('link', { name: t.addAnotherCalendar }),
    ).toBeVisible()
    expect(screen.getByText('Apple')).toBeVisible()
    expect(screen.getByText(t.googleAccount)).toBeVisible()
    expect(screen.getByText(t.defaultCalendar)).toBeVisible()

    fireEvent.click(button(t.connectedCalendars))
    expect(screen.queryByText(t.defaultCalendar)).toBeNull()
  })

  it('names the first account when none is the default, and a nameless one as Google', () => {
    const { unmount } = manager([{ ...APPLE, provider: 'outlook' }])
    fireEvent.click(button(`${t.connectedCalendars} ${t.googleAccount}`))
    expect(screen.getByText('outlook')).toBeVisible()
    unmount()

    manager([{ ...GOOGLE, isDefault: false }])
    fireEvent.click(button(`${t.connectedCalendars} ana@gmail.com`))
    expect(screen.getByText('Google')).toBeVisible()
    expect(screen.queryByText(t.defaultCalendar)).toBeNull()
  })

  it('makes a calendar the default and disconnects after a confirmation', () => {
    manager([GOOGLE, APPLE])
    fireEvent.click(button(`${t.connectedCalendars} ana@gmail.com +1`))

    fireEvent.click(button(t.makeDefault))
    expect(hooks.setDefault.mutate).toHaveBeenCalledWith('a1')

    const apple = screen.getByText('Apple').closest('li')!
    fireEvent.click(
      within(apple).getByRole('button', { name: t.disconnectCalendar }),
    )
    fireEvent.click(within(apple).getByRole('button', { name: c.cancel }))
    expect(screen.queryByText(t.disconnectConfirm)).toBeNull()

    fireEvent.click(
      within(apple).getByRole('button', { name: t.disconnectCalendar }),
    )
    expect(screen.getByText(t.disconnectConfirm)).toBeVisible()
    expect(
      within(apple).queryByRole('button', { name: t.makeDefault }),
    ).toBeNull()
    fireEvent.click(
      within(apple).getByRole('button', { name: t.disconnectCalendar }),
    )

    expect(hooks.disconnect.mutate).toHaveBeenCalledWith('a1')
    expect(screen.queryByText(t.disconnectConfirm)).toBeNull()
  })

  it('connects Apple with an app password and closes the form once saved', () => {
    hooks.apple.mutate.mockImplementation((_, options) => options.onSuccess())
    manager([], { premium: true })

    fireEvent.click(button(c.connectApple))
    expect(hooks.apple.reset).toHaveBeenCalled()
    expect(screen.getByText(c.applePasswordHint)).toBeVisible()
    type(c.appleEmail, 'ana@icloud.com')
    type(c.applePassword, 'abcd-efgh')
    fireEvent.click(button(c.connect))

    expect(hooks.apple.mutate).toHaveBeenCalledWith(
      { email: 'ana@icloud.com', appPassword: 'abcd-efgh' },
      expect.any(Object),
    )
    expect(screen.queryByLabelText(c.appleEmail)).toBeNull()
  })

  it('connects cal.com with an API key, and can be cancelled', () => {
    manager([], { premium: true })

    fireEvent.click(button(c.connectCalcom))
    expect(screen.getByText(c.calcomReadOnly)).toBeVisible()
    type(c.calcomEmail, 'ana@cal.com')
    type(c.calcomApiKey, 'cal_live_1')
    fireEvent.click(button(c.connect))
    expect(hooks.calcom.mutate).toHaveBeenCalledWith(
      { email: 'ana@cal.com', apiKey: 'cal_live_1' },
      expect.any(Object),
    )

    fireEvent.click(button(c.cancel))
    expect(screen.queryByLabelText(c.calcomEmail)).toBeNull()
  })

  it('holds the form while connecting and reports a refused connection', () => {
    hooks.calcom.isPending = true
    hooks.apple.isError = true
    manager([], { premium: true })

    fireEvent.click(button(c.connectApple))

    expect(button(c.connecting)).toBeDisabled()
    expect(screen.getByText(c.connectError)).toBeVisible()
  })
})
