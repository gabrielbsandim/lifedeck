import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import {
  useDisconnectVideo,
  useVideoConnections,
  videoConnectPath,
} from '@/lib/api/use-video-connections'
import { createWrapper, mockFetchOnce } from '@/lib/api/test-utils'

const VIEW = {
  provider: 'zoom',
  available: true,
  connection: {
    id: 'a1c8f2e4-5b6d-4c7e-8f90-1a2b3c4d5e6f',
    accountEmail: 'ana@zoom.test',
    connectedAt: '2026-11-29T08:00:00.000Z',
  },
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('video connections', () => {
  it('lists the providers with their connection', async () => {
    const fetchMock = mockFetchOnce({ data: [VIEW] })
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useVideoConnections(), {
      wrapper: Wrapper,
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual([VIEW])
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/booking/video',
      expect.objectContaining({ credentials: 'include' }),
    )
  })

  it('disconnects a provider and points at its consent route', async () => {
    const fetchMock = mockFetchOnce({ data: { disconnected: true } })
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useDisconnectVideo(), {
      wrapper: Wrapper,
    })
    await act(() => result.current.mutateAsync('teams'))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/booking/video/teams',
      expect.objectContaining({ method: 'DELETE' }),
    )
    expect(videoConnectPath('zoom')).toBe('/api/v1/booking/video/zoom/connect')
  })
})
