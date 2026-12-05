import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { WebVitals } from '@/components/web-vitals'

let report: (metric: Record<string, unknown>) => void = () => {}

vi.mock('next/web-vitals', () => ({
  useReportWebVitals: (cb: typeof report) => {
    report = cb
  },
}))

const metric = {
  name: 'LCP',
  value: 1200,
  rating: 'good',
  id: 'v1-1',
  extra: 1,
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'sendBeacon')
})

describe('WebVitals', () => {
  it('beacons the trimmed metric to the vitals endpoint', () => {
    const sendBeacon = vi.fn()
    Object.defineProperty(navigator, 'sendBeacon', {
      value: sendBeacon,
      configurable: true,
    })
    const { container } = render(<WebVitals />)
    report(metric)
    expect(container).toBeEmptyDOMElement()
    expect(sendBeacon).toHaveBeenCalledWith(
      '/api/v1/vitals',
      JSON.stringify({
        name: 'LCP',
        value: 1200,
        rating: 'good',
        id: 'v1-1',
      }),
    )
  })

  it('does nothing when sendBeacon is unavailable', () => {
    render(<WebVitals />)
    expect(() => report(metric)).not.toThrow()
  })
})
