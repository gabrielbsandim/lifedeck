import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { createPairingHooks, whatsappChannelKey } from '@/hooks/pairing'
import {
  createWrapper,
  mockFetchOnce,
  testDeps,
} from '@/testing/hook-test-utils'

const { useStartWhatsappPairing, useWhatsappChannel } =
  createPairingHooks(testDeps)

const PATH = '/api/v1/messaging/whatsapp/pairing'

describe('pairing hooks', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it.each([
    [
      'with the phone it was given',
      '+5511999990000',
      { phone: '+5511999990000' },
    ],
    ['with an empty body when no phone is known', undefined, {}],
  ])('starts a pairing %s', async (_, phone, body) => {
    const fetchMock = mockFetchOnce({
      data: { status: 'pending', code: 'AB12' },
    })
    const { Wrapper, queryClient } = createWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useStartWhatsappPairing(), {
      wrapper: Wrapper,
    })
    result.current.mutate(phone)

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(fetchMock).toHaveBeenCalledWith(
      PATH,
      expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }),
    )
    expect(invalidate).toHaveBeenCalledWith({ queryKey: whatsappChannelKey })
    expect(result.current.data).toEqual({ status: 'pending', code: 'AB12' })
  })

  it('reads the channel once when it is linked', async () => {
    const fetchMock = mockFetchOnce({ data: { status: 'linked' } })
    const { Wrapper, queryClient } = createWrapper()

    const { result } = renderHook(() => useWhatsappChannel(), {
      wrapper: Wrapper,
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(fetchMock).toHaveBeenCalledWith(PATH, expect.any(Object))
    const query = queryClient
      .getQueryCache()
      .find({ queryKey: whatsappChannelKey })
    expect(query?.observers[0]?.options.refetchInterval).toBeTypeOf('function')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('keeps asking while a pairing is pending', async () => {
    const fetchMock = mockFetchOnce({ data: { status: 'pending' } })
    const { Wrapper } = createWrapper()

    renderHook(() => useWhatsappChannel(), { wrapper: Wrapper })

    await waitFor(
      () => expect(fetchMock.mock.calls.length).toBeGreaterThan(1),
      {
        timeout: 6000,
      },
    )
  }, 8000)

  it('does not ask while it is turned off', () => {
    const fetchMock = mockFetchOnce({ data: { status: 'none' } })
    const { Wrapper } = createWrapper()

    renderHook(() => useWhatsappChannel(false), { wrapper: Wrapper })

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
