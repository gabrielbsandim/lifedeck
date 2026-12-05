import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { ServiceWorkerRegister } from '@/components/service-worker-register'

const register = vi.fn()

function stubServiceWorker() {
  register.mockReset()
  register.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { register },
    configurable: true,
  })
}

afterEach(() => {
  vi.unstubAllEnvs()
  Reflect.deleteProperty(navigator, 'serviceWorker')
})

describe('ServiceWorkerRegister', () => {
  it('registers /sw.js in production', () => {
    vi.stubEnv('NODE_ENV', 'production')
    stubServiceWorker()
    const { container } = render(<ServiceWorkerRegister />)
    expect(register).toHaveBeenCalledWith('/sw.js')
    expect(container).toBeEmptyDOMElement()
  })

  it('swallows a registration failure', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    stubServiceWorker()
    register.mockRejectedValue(new Error('blocked'))
    render(<ServiceWorkerRegister />)
    await Promise.resolve()
    expect(register).toHaveBeenCalledTimes(1)
  })

  it('does nothing outside production', () => {
    vi.stubEnv('NODE_ENV', 'test')
    stubServiceWorker()
    render(<ServiceWorkerRegister />)
    expect(register).not.toHaveBeenCalled()
  })

  it('does nothing when the browser has no service worker', () => {
    vi.stubEnv('NODE_ENV', 'production')
    register.mockReset()
    render(<ServiceWorkerRegister />)
    expect(register).not.toHaveBeenCalled()
  })
})
