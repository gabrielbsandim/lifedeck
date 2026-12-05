import { beforeEach, describe, expect, it, vi } from 'vitest'

const put = vi.fn()
const del = vi.fn()

vi.mock('@vercel/blob', () => ({
  put: (...args: unknown[]) => put(...args),
  del: (...args: unknown[]) => del(...args),
}))

const { VercelBlobStorage } = await import('@/storage/vercel-blob-storage')

describe('VercelBlobStorage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    put.mockResolvedValue({ url: 'https://blob.test/avatars/ana-x1.png' })
  })

  it('uploads a public file under a name nobody can guess', async () => {
    const data = new TextEncoder().encode('png')

    const stored = await new VercelBlobStorage('blob-token').upload({
      key: 'avatars/ana.png',
      data,
      contentType: 'image/png',
    })

    expect(stored).toEqual({ url: 'https://blob.test/avatars/ana-x1.png' })
    const [key, body, options] = put.mock.calls[0]!
    expect(key).toBe('avatars/ana.png')
    expect(Buffer.from(body).toString()).toBe('png')
    expect(options).toEqual({
      access: 'public',
      contentType: 'image/png',
      addRandomSuffix: true,
      token: 'blob-token',
    })
  })

  it('removes a file by its URL', async () => {
    await new VercelBlobStorage().remove('https://blob.test/avatars/old.png')

    expect(del).toHaveBeenCalledWith('https://blob.test/avatars/old.png', {
      token: undefined,
    })
  })
})
