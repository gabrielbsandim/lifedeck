import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ChatText } from '@/components/chat-text'

describe('ChatText', () => {
  it('renders bold spans and bullet lines', () => {
    render(<ChatText text={'Hello **world**\n- first item'} />)

    expect(screen.getByText('world').tagName).toBe('STRONG')
    expect(screen.getByText('Hello').tagName).toBe('SPAN')
    expect(screen.getByText('first item')).toBeTruthy()
    expect(screen.getAllByText('•')).toHaveLength(1)
  })

  it('renders plain lines without a bullet marker', () => {
    render(<ChatText text="just text" />)

    expect(screen.getByText('just text')).toBeTruthy()
    expect(screen.queryByText('•')).toBeNull()
  })
})
