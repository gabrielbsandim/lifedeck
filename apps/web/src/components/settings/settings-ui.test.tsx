import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import {
  HubRow,
  HubRowGroup,
  SectionCard,
  SegmentedControl,
  SettingsGroup,
  SubpageHeader,
  Toggle,
} from '@/components/settings/settings-ui'

describe('SettingsGroup', () => {
  it('renders a heading and a description when given', () => {
    render(
      <SettingsGroup title="Account" description="Who you are">
        <SectionCard>body</SectionCard>
      </SettingsGroup>,
    )

    expect(screen.getByRole('heading', { name: 'Account' })).toBeVisible()
    expect(screen.getByText('Who you are')).toBeVisible()
    expect(screen.getByText('body')).toBeVisible()
  })

  it.each([
    [{ title: 'Only a title' }, 1],
    [{ description: 'Only a description' }, 0],
    [{}, 0],
  ])('renders only what it gets (%o)', (props, headings) => {
    render(<SettingsGroup {...props}>child</SettingsGroup>)

    expect(screen.queryAllByRole('heading')).toHaveLength(headings)
    expect(screen.getByText('child')).toBeVisible()
  })
})

describe('Toggle', () => {
  it('is a labelled switch that reports its state and taps', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <Toggle checked={false} onChange={onChange} label="Reminders" />,
    )

    const toggle = screen.getByRole('switch', { name: 'Reminders' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(toggle)
    expect(onChange).toHaveBeenCalledOnce()

    rerender(<Toggle checked onChange={onChange} label="Reminders" disabled />)
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    expect(toggle).toBeDisabled()
  })
})

describe('SegmentedControl', () => {
  it('presses the current option and reports the chosen one', () => {
    const onChange = vi.fn()
    render(
      <SegmentedControl
        value="pix"
        onChange={onChange}
        options={[
          { value: 'pix', label: 'Pix', badge: <span>new</span> },
          { value: 'card', label: 'Card' },
        ]}
      />,
    )

    expect(screen.getByRole('button', { name: /Pix/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Card' }))
    expect(onChange).toHaveBeenCalledWith('card')
    expect(screen.getByText('new')).toBeVisible()
  })
})

describe('SubpageHeader', () => {
  it('goes back and shows the slot on the right', () => {
    const onBack = vi.fn()
    render(
      <SubpageHeader
        title="Billing"
        onBack={onBack}
        backLabel="Back"
        right={<span>extra</span>}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onBack).toHaveBeenCalledOnce()
    expect(screen.getByText('Billing')).toBeVisible()
    expect(screen.getByText('extra')).toBeVisible()
  })
})

describe('HubRow', () => {
  it('links when given an href, with a chevron', () => {
    const { container } = render(
      <HubRowGroup>
        <HubRow
          icon={<i />}
          label="Plans"
          detail="Pro"
          href="/settings/billing"
        />
      </HubRowGroup>,
    )

    expect(screen.getByRole('link', { name: /Plans/ })).toHaveAttribute(
      'href',
      '/settings/billing',
    )
    expect(screen.getByText('Pro')).toBeVisible()
    expect(container.querySelectorAll('svg')).toHaveLength(1)
  })

  it('is a button otherwise, and a danger row drops the chevron', () => {
    const onClick = vi.fn()
    const { container } = render(
      <HubRow
        icon={<i />}
        iconClassName="bg-danger"
        label="Sign out"
        onClick={onClick}
        tone="danger"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(onClick).toHaveBeenCalledOnce()
    expect(screen.getByText('Sign out')).toHaveClass('text-danger')
    expect(container.querySelector('svg')).toBeNull()
  })
})
