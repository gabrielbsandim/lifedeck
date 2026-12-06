import { generateKeyPairSync, verify } from 'node:crypto'
import { mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  type PlayApi,
  type PlayTrack,
  completed,
  googleAssertion,
  httpPlayApi,
  parseReleases,
  runCommand,
  runRollout,
} from '@/lib/store/play-rollout'

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
})
const account = {
  client_email: 'ci@project.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
}

const NOW = Date.parse('2026-12-10T12:00:00Z')

const staged: PlayTrack = {
  track: 'production',
  releases: [
    {
      name: 'v1.2.0',
      status: 'inProgress',
      userFraction: 0.2,
      versionCodes: ['12'],
    },
    { name: 'v1.1.0', status: 'completed', versionCodes: ['11'] },
  ],
}

function fakeApi(track: PlayTrack) {
  const api: PlayApi = {
    openEdit: vi.fn(() => Promise.resolve('edit-1')),
    getTrack: vi.fn(() => Promise.resolve(track)),
    putTrack: vi.fn(() => Promise.resolve()),
    commit: vi.fn(() => Promise.resolve()),
    discard: vi.fn(() => Promise.resolve()),
  }
  return api
}

const output = () => ({ log: vi.fn(), error: vi.fn() })

const options = (releasedAt: Record<string, string>) => ({
  releasedAt,
  now: NOW,
  minDays: 3,
})

describe('googleAssertion', () => {
  it('signs an RS256 assertion for the publisher scope', () => {
    const [head, body, signature] = googleAssertion(account, 100).split(
      '.',
    ) as [string, string, string]
    expect(JSON.parse(Buffer.from(body, 'base64url').toString())).toEqual({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: 'https://oauth2.googleapis.com/token',
      iat: 100,
      exp: 3700,
    })
    const valid = verify(
      'sha256',
      Buffer.from(`${head}.${body}`),
      publicKey,
      Buffer.from(signature, 'base64url'),
    )
    expect(valid).toBe(true)
  })
})

describe('httpPlayApi', () => {
  const json = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), { status })

  it('trades the assertion for a token and drives the edit', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ access_token: 'tok' }))
      .mockResolvedValueOnce(json({ id: 'edit-9' }))
      .mockResolvedValueOnce(json(staged))
      .mockResolvedValueOnce(json({}))
      .mockResolvedValueOnce(json({}))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    const api = await httpPlayApi(account, fetcher, () => 1_000)
    await expect(api.openEdit()).resolves.toBe('edit-9')
    await expect(api.getTrack('edit-9')).resolves.toEqual(staged)
    await api.putTrack('edit-9', staged)
    await api.commit('edit-9')
    await api.discard('edit-9')
    const calls = fetcher.mock.calls.map(([url, init]) => [
      init?.method,
      String(url).replace(
        'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.lifedeck.app',
        '',
      ),
    ])
    expect(calls).toEqual([
      ['POST', 'https://oauth2.googleapis.com/token'],
      ['POST', '/edits'],
      ['GET', '/edits/edit-9/tracks/production'],
      ['PUT', '/edits/edit-9/tracks/production'],
      ['POST', '/edits/edit-9:commit'],
      ['DELETE', '/edits/edit-9'],
    ])
    const headers = fetcher.mock.calls[1]?.[1]?.headers as Record<
      string,
      string
    >
    expect(headers.Authorization).toBe('Bearer tok')
    expect(fetcher.mock.calls[3]?.[1]?.body).toBe(JSON.stringify(staged))
  })

  it('throws with the status of a refused token', async () => {
    const fetcher = vi.fn<typeof fetch>(() =>
      Promise.resolve(json({ error: 'invalid_grant' }, 400)),
    )
    await expect(httpPlayApi(account, fetcher)).rejects.toThrow(
      'The Google token endpoint answered 400: {"error":"invalid_grant"}',
    )
  })
})

describe('completed', () => {
  it('completes the named release in place of the one it replaces', () => {
    const track: PlayTrack = {
      ...staged,
      releases: [
        ...staged.releases!,
        { name: 'v1.3.0', status: 'draft', versionCodes: ['13'] },
      ],
    }
    expect(completed(track, 'v1.2.0').releases).toEqual([
      { name: 'v1.2.0', status: 'completed', versionCodes: ['12'] },
      { name: 'v1.3.0', status: 'draft', versionCodes: ['13'] },
    ])
  })

  it('keeps a track with no releases empty', () => {
    expect(completed({ track: 'production' }, 'v1')).toEqual({
      track: 'production',
      releases: [],
    })
  })
})

describe('runRollout', () => {
  it('completes a staged release that is old enough', async () => {
    const api = fakeApi(staged)
    const out = output()
    await expect(
      runRollout(api, options({ 'v1.2.0': '2026-12-06T12:00:00Z' }), out),
    ).resolves.toBe(0)
    expect(api.putTrack).toHaveBeenCalledWith(
      'edit-1',
      completed(staged, 'v1.2.0'),
    )
    expect(api.commit).toHaveBeenCalledWith('edit-1')
    expect(out.log).toHaveBeenCalledWith(
      'v1.2.0 now rolls out to every Play user.',
    )
  })

  it('waits while the release is younger than the minimum', async () => {
    const api = fakeApi(staged)
    const out = output()
    await runRollout(api, options({ 'v1.2.0': '2026-12-09T12:00:00Z' }), out)
    expect(api.discard).toHaveBeenCalledWith('edit-1')
    expect(api.commit).not.toHaveBeenCalled()
    expect(out.log).toHaveBeenCalledWith(
      'v1.2.0 stays at 0.2 until it is 3 days old.',
    )
  })

  it('waits on a staged release with no known date or name', async () => {
    const api = fakeApi({
      track: 'production',
      releases: [{ status: 'inProgress', userFraction: 0.2 }],
    })
    const out = output()
    await runRollout(api, options({}), out)
    expect(api.commit).not.toHaveBeenCalled()
    expect(out.log).toHaveBeenCalledWith(
      'The staged release stays at 0.2 until it is 3 days old.',
    )
  })

  it('does nothing without a staged release', async () => {
    const api = fakeApi({ track: 'production' })
    const out = output()
    await runRollout(api, options({}), out)
    expect(api.discard).toHaveBeenCalled()
    expect(out.log).toHaveBeenCalledWith('No staged Play release to complete.')
  })

  it('reports a failure and exits with 1', async () => {
    const api = fakeApi(staged)
    api.openEdit = () => Promise.reject('plain')
    const out = output()
    await expect(runRollout(api, options({}), out)).resolves.toBe(1)
    expect(out.error).toHaveBeenCalledWith('plain')
  })
})

describe('command line', () => {
  const releasesFile = () => {
    const file = path.join(mkdtempSync(path.join(os.tmpdir(), 'play-')), 'r')
    writeFileSync(
      file,
      JSON.stringify([
        { tagName: 'v1.2.0', publishedAt: '2026-12-01T00:00:00Z' },
      ]),
    )
    return file
  }

  it('maps tags to their publish dates', () => {
    expect(
      parseReleases('[{"tagName":"v1","publishedAt":"2026-01-01"}]'),
    ).toEqual({ v1: '2026-01-01' })
  })

  it('refuses to run without the file and the account', async () => {
    const out = output()
    await expect(runCommand([], {}, undefined, undefined, out)).resolves.toBe(1)
    expect(out.error).toHaveBeenCalledWith(
      'Needs --releases <file>, PLAY_SERVICE_ACCOUNT and a --min-days of 0 or more',
    )
  })

  it('refuses a minimum age that is not a number', async () => {
    const out = output()
    await expect(
      runCommand(
        ['--releases', releasesFile(), '--min-days'],
        { PLAY_SERVICE_ACCOUNT: JSON.stringify(account) },
        undefined,
        undefined,
        out,
      ),
    ).resolves.toBe(1)
    expect(out.error).toHaveBeenCalled()
  })

  it('completes a release of any age with a minimum of 0 days', async () => {
    const api = fakeApi(staged)
    const out = output()
    await expect(
      runCommand(
        ['--releases', releasesFile(), '--min-days', '0'],
        { PLAY_SERVICE_ACCOUNT: JSON.stringify(account) },
        () => Promise.resolve(api),
        () => Date.parse('2026-12-01T00:00:01Z'),
        out,
      ),
    ).resolves.toBe(0)
    expect(api.commit).toHaveBeenCalledWith('edit-1')
    expect(out.log).toHaveBeenCalledWith(
      'v1.2.0 now rolls out to every Play user.',
    )
  })

  it('runs the rollout with the account from the environment', async () => {
    const api = fakeApi(staged)
    const makeApi = vi.fn(() => Promise.resolve(api))
    const out = output()
    await expect(
      runCommand(
        ['--releases', releasesFile()],
        { PLAY_SERVICE_ACCOUNT: JSON.stringify(account) },
        makeApi,
        () => NOW,
        out,
      ),
    ).resolves.toBe(0)
    expect(makeApi).toHaveBeenCalledWith(account)
    expect(api.commit).toHaveBeenCalled()
  })

  it('reports an account Google refuses', async () => {
    const out = output()
    await expect(
      runCommand(
        ['--releases', releasesFile()],
        { PLAY_SERVICE_ACCOUNT: '{}' },
        () => Promise.reject(new Error('refused')),
        () => NOW,
        out,
      ),
    ).resolves.toBe(1)
    expect(out.error).toHaveBeenCalledWith('refused')
  })

  it('reports a thrown value that is not an Error', async () => {
    const out = output()
    await runCommand(
      ['--releases', releasesFile()],
      { PLAY_SERVICE_ACCOUNT: '{}' },
      () => Promise.reject('plain'),
      () => NOW,
      out,
    )
    expect(out.error).toHaveBeenCalledWith('plain')
  })

  it('reports an Error from the Play API', async () => {
    const api = fakeApi(staged)
    api.getTrack = () => Promise.reject(new Error('quota'))
    const out = output()
    await expect(runRollout(api, options({}), out)).resolves.toBe(1)
    expect(out.error).toHaveBeenCalledWith('quota')
  })
})
