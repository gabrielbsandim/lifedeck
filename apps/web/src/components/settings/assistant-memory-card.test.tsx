import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { SessionUser } from '@/lib/api/use-session'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { AssistantMemoryCard } from '@/components/settings/assistant-memory-card'

const setProfile = { mutate: vi.fn(), isPending: false, isSuccess: false }

vi.mock('@/lib/api/use-account', () => ({
  useSetAssistantProfile: () => setProfile,
}))

const m = getMessages('en').assistantMemory

const PROFILE = {
  homeLocation: 'Pinheiros',
  workLocation: null,
  wakeHour: 7,
  quietHoursStart: null,
  quietHoursEnd: null,
  workHoursStart: null,
  workHoursEnd: null,
  briefEnabled: false,
  briefHour: null,
  nudgesEnabled: true,
  people: [{ name: 'Bia', relationship: null }],
  notes: ['Vegetarian'],
}

function renderCard(profile: Partial<typeof PROFILE> = {}) {
  const user = {
    assistantProfile: { ...PROFILE, ...profile },
  } as unknown as SessionUser
  return render(
    <MessagesProvider locale="en" messages={getMessages('en')}>
      <AssistantMemoryCard user={user} />
    </MessagesProvider>,
  )
}

const save = () => screen.getByRole('button', { name: m.save })
const change = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } })

describe('AssistantMemoryCard', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    Object.assign(setProfile, { isPending: false, isSuccess: false })
  })

  it('starts from what is saved, with Save off until something changes', () => {
    renderCard()

    expect(screen.getByPlaceholderText(m.homePlaceholder)).toHaveValue(
      'Pinheiros',
    )
    expect(screen.getByRole('combobox', { name: m.wakeHour })).toHaveValue('7')
    expect(screen.getByRole('textbox', { name: m.personName })).toHaveValue(
      'Bia',
    )
    expect(screen.getByText('Vegetarian')).toBeVisible()
    expect(save()).toBeDisabled()
  })

  it('saves a trimmed profile: blanks become null, nameless people drop', () => {
    renderCard()

    change(screen.getByPlaceholderText(m.homePlaceholder), '  ')
    change(screen.getByPlaceholderText(m.workPlaceholder), ' Faria Lima ')
    change(screen.getByRole('combobox', { name: m.wakeHour }), '')
    change(
      screen.getByRole('combobox', { name: `${m.quietHours} ${m.rangeStart}` }),
      '22',
    )
    change(
      screen.getByRole('combobox', { name: `${m.quietHours} ${m.rangeEnd}` }),
      '6',
    )
    change(
      screen.getByRole('textbox', { name: m.personRelationship }),
      ' sister ',
    )
    fireEvent.click(screen.getByRole('button', { name: m.addPerson }))
    fireEvent.click(save())

    expect(setProfile.mutate).toHaveBeenCalledWith({
      ...PROFILE,
      homeLocation: null,
      workLocation: 'Faria Lima',
      wakeHour: null,
      quietHoursStart: 22,
      quietHoursEnd: 6,
      people: [{ name: 'Bia', relationship: 'sister' }],
    })
  })

  it('warns when work hours end before they start', () => {
    renderCard()
    const start = `${m.workHours} ${m.rangeStart}`
    const end = `${m.workHours} ${m.rangeEnd}`

    change(screen.getByRole('combobox', { name: start }), '9')
    expect(screen.queryByText(m.workHoursInvalid)).toBeNull()
    change(screen.getByRole('combobox', { name: end }), '9')
    expect(screen.getByText(m.workHoursInvalid)).toBeVisible()
    change(screen.getByRole('combobox', { name: end }), '18')
    expect(screen.queryByText(m.workHoursInvalid)).toBeNull()
  })

  it('asks for the brief hour only while the brief is on', () => {
    renderCard()

    expect(screen.queryByRole('combobox', { name: m.briefHour })).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: m.dailyBrief }))
    change(screen.getByRole('combobox', { name: m.briefHour }), '8')
    fireEvent.click(screen.getByRole('switch', { name: m.nudges }))
    fireEvent.click(save())

    expect(setProfile.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        briefEnabled: true,
        briefHour: 8,
        nudgesEnabled: false,
      }),
    )
  })

  it('adds and removes people and notes', () => {
    renderCard()

    fireEvent.click(screen.getByRole('button', { name: m.addPerson }))
    const names = screen.getAllByRole('textbox', { name: m.personName })
    change(names[1]!, 'Caio')
    expect(screen.getAllByRole('textbox', { name: m.personName })).toHaveLength(
      2,
    )

    const note = screen.getByRole('textbox', { name: m.notePlaceholder })
    expect(screen.getByRole('button', { name: m.addNote })).toBeDisabled()
    change(note, '   ')
    fireEvent.submit(note.closest('form')!)
    expect(screen.queryAllByRole('button', { name: m.remove })).toHaveLength(3)
    change(note, ' Runs at 6 ')
    fireEvent.click(screen.getByRole('button', { name: m.addNote }))
    expect(screen.getByText('Runs at 6')).toBeVisible()
    expect(note).toHaveValue('')

    const removes = screen.getAllByRole('button', { name: m.remove })
    fireEvent.click(removes[0]!)
    fireEvent.click(screen.getAllByRole('button', { name: m.remove })[1]!)
    fireEvent.click(save())

    expect(setProfile.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        people: [{ name: 'Caio', relationship: null }],
        notes: ['Runs at 6'],
      }),
    )
  })

  it('confirms a save once the form matches what is stored', () => {
    setProfile.isSuccess = true
    renderCard()
    expect(screen.getByText(m.saved)).toBeVisible()

    change(screen.getByPlaceholderText(m.homePlaceholder), 'Moema')
    expect(screen.queryByText(m.saved)).toBeNull()
  })

  it('holds Save while a save is running', () => {
    setProfile.isPending = true
    renderCard()

    change(screen.getByPlaceholderText(m.homePlaceholder), 'Moema')

    expect(save()).toBeDisabled()
  })
})
