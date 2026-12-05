import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import * as icons from '@/components/icons'

const entries = Object.entries(icons) as [
  string,
  (props: { size?: number; className?: string }) => React.JSX.Element,
][]

describe('icons', () => {
  it.each(entries)('%s renders a hidden svg and honours props', (_, Icon) => {
    const { container, rerender } = render(<Icon />)
    const svg = container.querySelector('svg')
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg?.getAttribute('width')).toBe(svg?.getAttribute('height'))

    rerender(<Icon size={40} className="custom" />)
    const sized = container.querySelector('svg')
    expect(sized).toHaveAttribute('width', '40')
    expect(sized).toHaveClass('custom')
  })
})
