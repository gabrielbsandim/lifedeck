import { generateKeyPairSync, verify } from 'node:crypto'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  type Api,
  type Clock,
  type ReviewOptions,
  type Resource,
  ascToken,
  diskOptions,
  findOrCreateVersion,
  httpApi,
  notesByAppleLocale,
  parseVersion,
  readKey,
  realClock,
  runCommand,
  runReview,
  submitForReview,
  waitForBuild,
  writeWhatsNew,
} from '@/lib/store/app-store-review'

const { privateKey, publicKey } = generateKeyPairSync('ec', {
  namedCurve: 'P-256',
})
const key = {
  id: 'KEY123',
  issuer: 'issuer-1',
  p8: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
}

const options: ReviewOptions = {
  appId: 'app-1',
  version: '1.1.0',
  notes: { 'en-US': 'English notes', 'pt-BR': 'Notas' },
  timeoutMs: 3_000,
  intervalMs: 1_000,
}

function fakeClock(): Clock & { slept: number[] } {
  let time = 0
  const slept: number[] = []
  return {
    slept,
    now: () => time,
    sleep: ms => {
      slept.push(ms)
      time += ms
      return Promise.resolve()
    },
  }
}

type Routes = Record<string, Resource[]>

function fakeApi(routes: Routes, created: Resource = { id: 'new' }) {
  const sent: { method: string; path: string; body: unknown }[] = []
  const api: Api = {
    get: vi.fn((route: string) => {
      const match = Object.keys(routes).find(prefix => route.startsWith(prefix))
      return Promise.resolve(match ? (routes[match] ?? []) : [])
    }),
    send: vi.fn((method, route, body) => {
      sent.push({ method, path: route, body })
      return Promise.resolve(method === 'POST' ? created : undefined)
    }),
  }
  return { api, sent }
}

const output = () => ({ log: vi.fn(), error: vi.fn() })

describe('ascToken', () => {
  it('signs an ES256 token App Store Connect accepts', () => {
    const token = ascToken(key, 1_000)
    const [head, body, signature] = token.split('.') as [string, string, string]
    expect(JSON.parse(Buffer.from(head, 'base64url').toString())).toEqual({
      alg: 'ES256',
      kid: 'KEY123',
      typ: 'JWT',
    })
    expect(JSON.parse(Buffer.from(body, 'base64url').toString())).toEqual({
      iss: 'issuer-1',
      iat: 1_000,
      exp: 2_200,
      aud: 'appstoreconnect-v1',
    })
    const valid = verify(
      'sha256',
      Buffer.from(`${head}.${body}`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(signature, 'base64url'),
    )
    expect(valid).toBe(true)
  })
})

describe('httpApi', () => {
  const respond = (status: number, json?: unknown) =>
    new Response(json === undefined ? null : JSON.stringify(json), { status })

  it('sends a bearer token and unwraps a list', async () => {
    const fetcher = vi.fn<typeof fetch>(() =>
      Promise.resolve(respond(200, { data: [{ id: 'b1' }] })),
    )
    const api = httpApi(key, fetcher, () => 5_000)
    await expect(api.get('/v1/builds')).resolves.toEqual([{ id: 'b1' }])
    const [url, init] = fetcher.mock.calls[0] ?? []
    expect(url).toBe('https://api.appstoreconnect.apple.com/v1/builds')
    expect(init?.method).toBe('GET')
    expect(init?.body).toBeUndefined()
    const headers = init?.headers as Record<string, string>
    expect(headers.Authorization).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/)
  })

  it('wraps a single resource in a list', async () => {
    const fetcher = vi.fn<typeof fetch>(() =>
      Promise.resolve(respond(200, { data: { id: 'v1' } })),
    )
    await expect(httpApi(key, fetcher).get('/v1/x')).resolves.toEqual([
      { id: 'v1' },
    ])
  })

  it('posts JSON and reads the created resource', async () => {
    const fetcher = vi.fn<typeof fetch>(() =>
      Promise.resolve(respond(201, { data: { id: 'created' } })),
    )
    const api = httpApi(key, fetcher)
    await expect(api.send('POST', '/v1/x', { a: 1 })).resolves.toEqual({
      id: 'created',
    })
    expect(fetcher.mock.calls[0]?.[1]?.body).toBe('{"a":1}')
  })

  it('returns nothing for a 204', async () => {
    const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(respond(204)))
    await expect(
      httpApi(key, fetcher).send('PATCH', '/v1/x', {}),
    ).resolves.toBeUndefined()
  })

  it('throws with the status and body of a failure', async () => {
    const fetcher = vi.fn<typeof fetch>(() =>
      Promise.resolve(respond(409, { errors: ['conflict'] })),
    )
    await expect(httpApi(key, fetcher).get('/v1/x')).rejects.toThrow(
      'GET /v1/x answered 409: {"errors":["conflict"]}',
    )
  })
})

describe('notesByAppleLocale', () => {
  it('spreads each language note over its Apple locales', () => {
    const notes = notesByAppleLocale(
      [
        { play: ['en-US', 'en-GB'], apple: ['en-US', 'en-GB'] },
        { play: ['it-IT'], apple: ['it'] },
        { play: ['de-DE'], apple: ['de-DE'] },
        { play: [], apple: ['fr-FR'] },
      ],
      play => ({ 'en-US': ' Hello \n', 'it-IT': 'Ciao', 'de-DE': '  ' })[play],
    )
    expect(notes).toEqual({ 'en-US': 'Hello', 'en-GB': 'Hello', it: 'Ciao' })
  })
})

describe('waitForBuild', () => {
  it('polls until a processed build shows up', async () => {
    const get = vi
      .fn<Api['get']>()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'build-9' }])
    const clock = fakeClock()
    const api: Api = { get, send: vi.fn() }
    await expect(waitForBuild(api, options, clock)).resolves.toBe('build-9')
    expect(clock.slept).toEqual([1_000])
    expect(get.mock.calls[0]?.[0]).toBe(
      '/v1/builds?filter[app]=app-1&filter[preReleaseVersion.version]=1.1.0&filter[processingState]=VALID&sort=-uploadedDate&limit=1',
    )
  })

  it('gives up at the deadline', async () => {
    const clock = fakeClock()
    const { api } = fakeApi({})
    await expect(waitForBuild(api, options, clock)).rejects.toThrow(
      'No processed build of 1.1.0 reached App Store Connect in time',
    )
    expect(clock.slept).toEqual([1_000, 1_000, 1_000])
  })
})

describe('findOrCreateVersion', () => {
  it('reuses the version that already exists', async () => {
    const existing = { id: 'v-1', attributes: { appVersionState: 'X' } }
    const { api, sent } = fakeApi({
      '/v1/apps/app-1/appStoreVersions': [existing],
    })
    await expect(findOrCreateVersion(api, 'app-1', '1.1.0')).resolves.toBe(
      existing,
    )
    expect(sent).toEqual([])
  })

  it('creates a version released right after approval', async () => {
    const { api, sent } = fakeApi({}, { id: 'v-new' })
    await expect(findOrCreateVersion(api, 'app-1', '1.1.0')).resolves.toEqual({
      id: 'v-new',
    })
    expect(sent[0]).toMatchObject({
      method: 'POST',
      path: '/v1/appStoreVersions',
      body: {
        data: {
          attributes: {
            platform: 'IOS',
            versionString: '1.1.0',
            releaseType: 'AFTER_APPROVAL',
          },
        },
      },
    })
  })

  it('fails when nothing comes back from the create', async () => {
    const api: Api = {
      get: () => Promise.resolve([]),
      send: () => Promise.resolve(undefined),
    }
    await expect(findOrCreateVersion(api, 'app-1', '1.1.0')).rejects.toThrow(
      'App Store Connect created no version 1.1.0',
    )
  })
})

describe('writeWhatsNew', () => {
  it('writes each locale and falls back to English', async () => {
    const { api, sent } = fakeApi({
      '/v1/appStoreVersions/v-1/appStoreVersionLocalizations': [
        { id: 'l-pt', attributes: { locale: 'pt-BR' } },
        { id: 'l-ja', attributes: { locale: 'ja' } },
      ],
    })
    await expect(writeWhatsNew(api, 'v-1', options.notes)).resolves.toBe(2)
    expect(sent.map(call => [call.path, call.body])).toEqual([
      [
        '/v1/appStoreVersionLocalizations/l-pt',
        {
          data: {
            type: 'appStoreVersionLocalizations',
            id: 'l-pt',
            attributes: { whatsNew: 'Notas' },
          },
        },
      ],
      [
        '/v1/appStoreVersionLocalizations/l-ja',
        {
          data: {
            type: 'appStoreVersionLocalizations',
            id: 'l-ja',
            attributes: { whatsNew: 'English notes' },
          },
        },
      ],
    ])
  })

  it('skips a locale with no note to give', async () => {
    const { api, sent } = fakeApi({
      '/v1/appStoreVersions/v-1/appStoreVersionLocalizations': [{ id: 'l-x' }],
    })
    await expect(writeWhatsNew(api, 'v-1', {})).resolves.toBe(0)
    expect(sent).toEqual([])
  })
})

describe('submitForReview', () => {
  it('opens a submission, adds the version and submits it', async () => {
    const { api, sent } = fakeApi({}, { id: 'sub-1' })
    await submitForReview(api, 'app-1', 'v-1')
    expect(sent.map(call => `${call.method} ${call.path}`)).toEqual([
      'POST /v1/reviewSubmissions',
      'POST /v1/reviewSubmissionItems',
      'PATCH /v1/reviewSubmissions/sub-1',
    ])
    expect(sent[2]?.body).toEqual({
      data: {
        type: 'reviewSubmissions',
        id: 'sub-1',
        attributes: { submitted: true },
      },
    })
  })

  it('reuses an open draft that already holds the version', async () => {
    const { api, sent } = fakeApi({
      '/v1/reviewSubmissions?': [{ id: 'draft' }],
      '/v1/reviewSubmissions/draft/items': [{ id: 'item' }],
    })
    await submitForReview(api, 'app-1', 'v-1')
    expect(sent.map(call => `${call.method} ${call.path}`)).toEqual([
      'PATCH /v1/reviewSubmissions/draft',
    ])
  })

  it('fails when the submission is not created', async () => {
    const api: Api = {
      get: () => Promise.resolve([]),
      send: () => Promise.resolve(undefined),
    }
    await expect(submitForReview(api, 'app-1', 'v-1')).rejects.toThrow(
      'App Store Connect created no review submission',
    )
  })
})

describe('runReview', () => {
  const ready = (state: Record<string, unknown>): Routes => ({
    '/v1/builds': [{ id: 'build-1' }],
    '/v1/apps/app-1/appStoreVersions': [{ id: 'v-1', attributes: state }],
    '/v1/appStoreVersions/v-1/appStoreVersionLocalizations': [
      { id: 'l-en', attributes: { locale: 'en-US' } },
    ],
  })

  it('attaches the build and sends the version to review', async () => {
    const { api, sent } = fakeApi(
      ready({ appVersionState: 'PREPARE_FOR_SUBMISSION' }),
      { id: 'sub-1' },
    )
    const out = output()
    await expect(runReview(api, options, fakeClock(), out)).resolves.toBe(0)
    expect(sent.map(call => `${call.method} ${call.path}`)).toEqual([
      'PATCH /v1/appStoreVersionLocalizations/l-en',
      'PATCH /v1/appStoreVersions/v-1/relationships/build',
      'POST /v1/reviewSubmissions',
      'POST /v1/reviewSubmissionItems',
      'PATCH /v1/reviewSubmissions/sub-1',
    ])
    expect(sent[1]?.body).toEqual({ data: { type: 'builds', id: 'build-1' } })
    expect(out.log).toHaveBeenCalledWith(
      '1.1.0 went to App Review with 1 localized notes.',
    )
  })

  it('leaves a version that is already with review alone', async () => {
    const { api, sent } = fakeApi(
      ready({ appStoreState: 'WAITING_FOR_REVIEW' }),
    )
    const out = output()
    await expect(runReview(api, options, fakeClock(), out)).resolves.toBe(0)
    expect(sent).toEqual([])
    expect(out.log).toHaveBeenCalledWith(
      '1.1.0 is already WAITING_FOR_REVIEW, nothing to submit.',
    )
  })

  it('reports a failure and exits with 1', async () => {
    const api: Api = {
      get: () => Promise.reject(new Error('boom')),
      send: vi.fn(),
    }
    const out = output()
    await expect(runReview(api, options, fakeClock(), out)).resolves.toBe(1)
    expect(out.error).toHaveBeenCalledWith('boom')
  })

  it('reports a thrown value that is not an Error', async () => {
    const api: Api = {
      get: () => Promise.reject('plain'),
      send: vi.fn(),
    }
    const out = output()
    await expect(runReview(api, options, fakeClock(), out)).resolves.toBe(1)
    expect(out.error).toHaveBeenCalledWith('plain')
  })
})

describe('command line', () => {
  it('reads a semantic version only', () => {
    expect(parseVersion(['--version', '1.2.3'])).toBe('1.2.3')
    expect(parseVersion(['--version', 'v1.2.3'])).toBeUndefined()
    expect(parseVersion(['--version'])).toBeUndefined()
    expect(parseVersion([])).toBeUndefined()
  })

  it('needs every part of the key', () => {
    expect(
      readKey({
        ASC_API_KEY_ID: 'id',
        ASC_API_KEY_ISSUER_ID: 'iss',
        ASC_API_KEY_P8: 'pem',
      }),
    ).toEqual({ id: 'id', issuer: 'iss', p8: 'pem' })
    expect(readKey({ ASC_API_KEY_ID: 'id' })).toBeUndefined()
  })

  it('reads the app id and every language note from the repo', () => {
    const read = diskOptions(path.resolve(process.cwd()), '1.1.0')
    expect(read.appId).toBe('6838782178')
    expect(read.version).toBe('1.1.0')
    expect(Object.keys(read.notes)).toEqual(
      expect.arrayContaining([
        'pt-BR',
        'en-US',
        'es-MX',
        'fr-CA',
        'de-DE',
        'it',
      ]),
    )
  })

  it('skips a language whose notes file is missing', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'asc-'))
    writeFileSync(
      path.join(root, 'eas.json'),
      JSON.stringify({ submit: { production: { ios: { ascAppId: 'a' } } } }),
    )
    mkdirSync(path.join(root, 'distribution'))
    writeFileSync(
      path.join(root, 'distribution/listing.json'),
      JSON.stringify([{ play: ['de-DE'], apple: ['de-DE'] }]),
    )
    expect(diskOptions(root, '1.1.0').notes).toEqual({})
  })

  it('refuses to run without a version and a key', async () => {
    const out = output()
    await expect(
      runCommand([], {}, process.cwd(), undefined, undefined, out),
    ).resolves.toBe(1)
    expect(out.error).toHaveBeenCalledWith(
      'Needs --version X.Y.Z and the ASC_API_KEY_* variables',
    )
  })

  it('runs the review with the key from the environment', async () => {
    const { api } = fakeApi({
      '/v1/builds': [{ id: 'build-1' }],
      '/v1/apps/': [{ id: 'v-1', attributes: { appStoreState: 'IN_REVIEW' } }],
    })
    const makeApi = vi.fn(() => api)
    const out = output()
    const env = {
      ASC_API_KEY_ID: 'id',
      ASC_API_KEY_ISSUER_ID: 'iss',
      ASC_API_KEY_P8: 'pem',
    }
    await expect(
      runCommand(
        ['--version', '1.1.0'],
        env,
        process.cwd(),
        makeApi,
        fakeClock(),
        out,
      ),
    ).resolves.toBe(0)
    expect(makeApi).toHaveBeenCalledWith({ id: 'id', issuer: 'iss', p8: 'pem' })
  })

  it('sleeps on the real clock', async () => {
    vi.useFakeTimers()
    const slept = realClock.sleep(10)
    vi.advanceTimersByTime(10)
    await expect(slept).resolves.toBeUndefined()
    vi.useRealTimers()
    expect(realClock.now()).toBeGreaterThan(0)
  })
})
