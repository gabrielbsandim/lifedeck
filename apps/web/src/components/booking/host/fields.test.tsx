import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import {
  CheckField,
  FormError,
  SelectField,
  errorMessage,
} from '@/components/booking/host/fields'

describe('SelectField', () => {
  it('labels the select and reports the choice', () => {
    const onChange = vi.fn()
    render(
      <SelectField label="Service" value="b" onChange={onChange}>
        <option value="a">A</option>
        <option value="b">B</option>
      </SelectField>,
    )

    const select = screen.getByLabelText('Service')
    expect(select).toHaveValue('b')
    fireEvent.change(select, { target: { value: 'a' } })
    expect(onChange).toHaveBeenCalledTimes(1)
  })
})

describe('CheckField', () => {
  it('shows the label and hint and reports the new checked state', () => {
    const onChange = vi.fn()
    render(
      <CheckField
        label="Approve"
        hint="Waits for you"
        checked={false}
        onChange={onChange}
      />,
    )

    expect(screen.getByText('Waits for you')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText(/Approve/))
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('works without a hint', () => {
    render(<CheckField label="Approve" checked onChange={vi.fn()} />)

    expect(screen.getByLabelText('Approve')).toBeChecked()
  })
})

describe('FormError', () => {
  it('renders nothing without a message', () => {
    const { container } = render(<FormError message={null} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('announces the message', () => {
    render(<FormError message="Nope" />)

    expect(screen.getByRole('alert')).toHaveTextContent('Nope')
  })
})

describe('errorMessage', () => {
  it('is null when there is no error', () => {
    expect(errorMessage(null, 'fallback')).toBeNull()
  })

  it('prefers the error message from the server', () => {
    expect(errorMessage(new Error('Slug taken'), 'fallback')).toBe('Slug taken')
  })

  it('falls back when the error carries no message or is not an Error', () => {
    expect(errorMessage(new Error(''), 'fallback')).toBe('fallback')
    expect(errorMessage('boom', 'fallback')).toBe('fallback')
  })
})
