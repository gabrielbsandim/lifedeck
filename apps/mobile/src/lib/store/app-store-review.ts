import { createPrivateKey, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export type AscKey = { id: string; issuer: string; p8: string }

export type Resource = { id: string; attributes?: Record<string, unknown> }

export type Api = {
  get: (path: string) => Promise<Resource[]>
  send: (
    method: 'POST' | 'PATCH',
    path: string,
    body: unknown,
  ) => Promise<Resource | undefined>
}

export type Clock = { now: () => number; sleep: (ms: number) => Promise<void> }

type Output = { log: (line: string) => void; error: (line: string) => void }

type ListingLocales = { play: string[]; apple: string[] }

export type ReviewOptions = {
  appId: string
  version: string
  notes: Record<string, string>
  timeoutMs: number
  intervalMs: number
}

const ASC_URL = 'https://api.appstoreconnect.apple.com'
const FALLBACK_LOCALE = 'en-US'

// Apple accepts metadata edits and a new submission only in these states;
// any other state means the version is already with review or live.
const EDITABLE_STATES = new Set([
  'PREPARE_FOR_SUBMISSION',
  'READY_FOR_REVIEW',
  'DEVELOPER_REJECTED',
  'REJECTED',
  'METADATA_REJECTED',
  'INVALID_BINARY',
])

export function ascToken(key: AscKey, nowSeconds: number): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  const head = encode({ alg: 'ES256', kid: key.id, typ: 'JWT' })
  // Apple refuses tokens that live longer than 20 minutes.
  const body = encode({
    iss: key.issuer,
    iat: nowSeconds,
    exp: nowSeconds + 1200,
    aud: 'appstoreconnect-v1',
  })
  const signature = sign('sha256', Buffer.from(`${head}.${body}`), {
    key: createPrivateKey(key.p8),
    dsaEncoding: 'ieee-p1363',
  }).toString('base64url')
  return `${head}.${body}.${signature}`
}

export function httpApi(
  key: AscKey,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
): Api {
  async function call(method: string, route: string, body?: unknown) {
    const response = await fetcher(`${ASC_URL}${route}`, {
      method,
      headers: {
        Authorization: `Bearer ${ascToken(key, Math.floor(now() / 1000))}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!response.ok) {
      throw new Error(
        `${method} ${route} answered ${response.status}: ${await response.text()}`,
      )
    }
    if (response.status === 204) {
      return undefined
    }
    const json = (await response.json()) as { data: Resource | Resource[] }
    return json.data
  }
  return {
    get: async route => {
      const data = await call('GET', route)
      return Array.isArray(data) ? data : [data as Resource]
    },
    send: async (method, route, body) =>
      (await call(method, route, body)) as Resource | undefined,
  }
}

export function notesByAppleLocale(
  listings: ListingLocales[],
  read: (play: string) => string | undefined,
): Record<string, string> {
  return Object.fromEntries(
    listings.flatMap(listing => {
      const text = read(listing.play[0] ?? '')?.trim()
      return text ? listing.apple.map(locale => [locale, text]) : []
    }),
  )
}

export async function waitForBuild(
  api: Api,
  options: ReviewOptions,
  clock: Clock,
): Promise<string> {
  const deadline = clock.now() + options.timeoutMs
  const route =
    `/v1/builds?filter[app]=${options.appId}` +
    `&filter[preReleaseVersion.version]=${options.version}` +
    '&filter[processingState]=VALID&sort=-uploadedDate&limit=1'
  for (;;) {
    const [build] = await api.get(route)
    if (build) {
      return build.id
    }
    if (clock.now() >= deadline) {
      throw new Error(
        `No processed build of ${options.version} reached App Store Connect in time`,
      )
    }
    await clock.sleep(options.intervalMs)
  }
}

const versionState = (version: Resource) =>
  String(
    version.attributes?.appVersionState ??
      version.attributes?.appStoreState ??
      '',
  )

export async function findOrCreateVersion(
  api: Api,
  appId: string,
  versionString: string,
): Promise<Resource> {
  const [existing] = await api.get(
    `/v1/apps/${appId}/appStoreVersions?filter[versionString]=${versionString}&filter[platform]=IOS&limit=1`,
  )
  if (existing) {
    return existing
  }
  const created = await api.send('POST', '/v1/appStoreVersions', {
    data: {
      type: 'appStoreVersions',
      attributes: {
        platform: 'IOS',
        versionString,
        releaseType: 'AFTER_APPROVAL',
      },
      relationships: { app: { data: { type: 'apps', id: appId } } },
    },
  })
  if (!created) {
    throw new Error(`App Store Connect created no version ${versionString}`)
  }
  return created
}

export async function writeWhatsNew(
  api: Api,
  versionId: string,
  notes: Record<string, string>,
): Promise<number> {
  const localizations = await api.get(
    `/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations?limit=50`,
  )
  const updates = localizations.flatMap(localization => {
    const locale = String(localization.attributes?.locale ?? '')
    const whatsNew = notes[locale] ?? notes[FALLBACK_LOCALE]
    return whatsNew ? [{ id: localization.id, whatsNew }] : []
  })
  for (const update of updates) {
    await api.send('PATCH', `/v1/appStoreVersionLocalizations/${update.id}`, {
      data: {
        type: 'appStoreVersionLocalizations',
        id: update.id,
        attributes: { whatsNew: update.whatsNew },
      },
    })
  }
  return updates.length
}

async function openSubmission(api: Api, appId: string): Promise<string> {
  const [draft] = await api.get(
    `/v1/reviewSubmissions?filter[app]=${appId}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW&limit=1`,
  )
  if (draft) {
    return draft.id
  }
  const created = await api.send('POST', '/v1/reviewSubmissions', {
    data: {
      type: 'reviewSubmissions',
      attributes: { platform: 'IOS' },
      relationships: { app: { data: { type: 'apps', id: appId } } },
    },
  })
  if (!created) {
    throw new Error('App Store Connect created no review submission')
  }
  return created.id
}

export async function submitForReview(
  api: Api,
  appId: string,
  versionId: string,
): Promise<void> {
  const submissionId = await openSubmission(api, appId)
  const items = await api.get(`/v1/reviewSubmissions/${submissionId}/items`)
  if (items.length === 0) {
    await api.send('POST', '/v1/reviewSubmissionItems', {
      data: {
        type: 'reviewSubmissionItems',
        relationships: {
          reviewSubmission: {
            data: { type: 'reviewSubmissions', id: submissionId },
          },
          appStoreVersion: {
            data: { type: 'appStoreVersions', id: versionId },
          },
        },
      },
    })
  }
  await api.send('PATCH', `/v1/reviewSubmissions/${submissionId}`, {
    data: {
      type: 'reviewSubmissions',
      id: submissionId,
      attributes: { submitted: true },
    },
  })
}

export async function runReview(
  api: Api,
  options: ReviewOptions,
  clock: Clock,
  output: Output,
): Promise<number> {
  try {
    const buildId = await waitForBuild(api, options, clock)
    const version = await findOrCreateVersion(
      api,
      options.appId,
      options.version,
    )
    const state = versionState(version)
    if (state && !EDITABLE_STATES.has(state)) {
      output.log(`${options.version} is already ${state}, nothing to submit.`)
      return 0
    }
    const written = await writeWhatsNew(api, version.id, options.notes)
    await api.send(
      'PATCH',
      `/v1/appStoreVersions/${version.id}/relationships/build`,
      { data: { type: 'builds', id: buildId } },
    )
    await submitForReview(api, options.appId, version.id)
    output.log(
      `${options.version} went to App Review with ${written} localized notes.`,
    )
    return 0
  } catch (error) {
    output.error(error instanceof Error ? error.message : String(error))
    return 1
  }
}

export function parseVersion(argv: string[]): string | undefined {
  const flag = argv.indexOf('--version')
  const value = flag === -1 ? undefined : argv[flag + 1]
  return value && /^\d+\.\d+\.\d+$/.test(value) ? value : undefined
}

export function readKey(
  env: Record<string, string | undefined>,
): AscKey | undefined {
  const { ASC_API_KEY_ID, ASC_API_KEY_ISSUER_ID, ASC_API_KEY_P8 } = env
  if (!ASC_API_KEY_ID || !ASC_API_KEY_ISSUER_ID || !ASC_API_KEY_P8) {
    return undefined
  }
  return {
    id: ASC_API_KEY_ID,
    issuer: ASC_API_KEY_ISSUER_ID,
    p8: ASC_API_KEY_P8,
  }
}

export function diskOptions(
  root: string,
  version: string,
): Omit<ReviewOptions, 'timeoutMs' | 'intervalMs'> {
  const read = (file: string) => readFileSync(path.join(root, file), 'utf8')
  const eas = JSON.parse(read('eas.json')) as {
    submit: { production: { ios: { ascAppId: string } } }
  }
  const listings = JSON.parse(
    read('distribution/listing.json'),
  ) as ListingLocales[]
  const notes = notesByAppleLocale(listings, play => {
    try {
      return read(`distribution/whatsnew/whatsnew-${play}`)
    } catch {
      return undefined
    }
  })
  return { appId: eas.submit.production.ios.ascAppId, version, notes }
}

export const realClock: Clock = {
  now: Date.now,
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
}

export async function runCommand(
  argv: string[],
  env: Record<string, string | undefined>,
  root: string,
  makeApi: (key: AscKey) => Api = httpApi,
  clock: Clock = realClock,
  output: Output = console,
): Promise<number> {
  const version = parseVersion(argv)
  const key = readKey(env)
  if (!version || !key) {
    output.error('Needs --version X.Y.Z and the ASC_API_KEY_* variables')
    return 1
  }
  const options = {
    ...diskOptions(root, version),
    timeoutMs: 170 * 60_000,
    intervalMs: 60_000,
  }
  return runReview(makeApi(key), options, clock, output)
}

// Runs as `node src/lib/store/app-store-review.ts --version X.Y.Z`, so it
// imports nothing through the `@/` alias that only the bundler resolves.
const entry = process.argv[1]
if (entry && path.resolve(entry) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../..',
  )
  void runCommand(process.argv.slice(2), process.env, root).then(code => {
    process.exitCode = code
  })
}
