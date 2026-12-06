import { createPrivateKey, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export type ServiceAccount = { client_email: string; private_key: string }

export type PlayRelease = {
  name?: string
  status?: string
  userFraction?: number
  versionCodes?: string[]
  releaseNotes?: unknown[]
}

export type PlayTrack = { track: string; releases?: PlayRelease[] }

export type PlayApi = {
  openEdit: () => Promise<string>
  getTrack: (edit: string) => Promise<PlayTrack>
  putTrack: (edit: string, track: PlayTrack) => Promise<void>
  commit: (edit: string) => Promise<void>
  discard: (edit: string) => Promise<void>
}

type Output = { log: (line: string) => void; error: (line: string) => void }

export type RolloutOptions = {
  releasedAt: Record<string, string>
  now: number
  minDays: number
}

const PACKAGE = 'com.lifedeck.app'
const TRACK = 'production'
const DAY_MS = 86_400_000
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const EDITS_URL = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/edits`

export function googleAssertion(
  account: ServiceAccount,
  nowSeconds: number,
): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  const head = encode({ alg: 'RS256', typ: 'JWT' })
  const body = encode({
    iss: account.client_email,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  })
  const signature = sign('sha256', Buffer.from(`${head}.${body}`), {
    key: createPrivateKey(account.private_key),
  }).toString('base64url')
  return `${head}.${body}.${signature}`
}

async function ensureOk(response: Response, what: string): Promise<Response> {
  if (!response.ok) {
    throw new Error(
      `${what} answered ${response.status}: ${await response.text()}`,
    )
  }
  return response
}

export async function httpPlayApi(
  account: ServiceAccount,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<PlayApi> {
  const tokenResponse = await ensureOk(
    await fetcher(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: googleAssertion(account, Math.floor(now() / 1000)),
      }).toString(),
    }),
    'The Google token endpoint',
  )
  const { access_token: token } = (await tokenResponse.json()) as {
    access_token: string
  }
  async function call(method: string, route: string, body?: unknown) {
    const response = await fetcher(`${EDITS_URL}${route}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return ensureOk(response, `${method} edits${route}`)
  }
  return {
    openEdit: async () => {
      const edit = (await (await call('POST', '')).json()) as { id: string }
      return edit.id
    },
    getTrack: async edit =>
      (await (
        await call('GET', `/${edit}/tracks/${TRACK}`)
      ).json()) as PlayTrack,
    putTrack: async (edit, track) => {
      await call('PUT', `/${edit}/tracks/${TRACK}`, track)
    },
    commit: async edit => {
      await call('POST', `/${edit}:commit`)
    },
    discard: async edit => {
      await call('DELETE', `/${edit}`)
    },
  }
}

// Play refuses a track with two completed releases, so the one it replaces goes.
export function completed(track: PlayTrack, name: string): PlayTrack {
  return {
    ...track,
    releases: (track.releases ?? [])
      .filter(
        release => release.name === name || release.status !== 'completed',
      )
      .map(release => {
        if (release.name !== name) {
          return release
        }
        const { userFraction: _fraction, ...rest } = release
        return { ...rest, status: 'completed' }
      }),
  }
}

function ageInDays(options: RolloutOptions, name: string): number | undefined {
  const released = options.releasedAt[name]
  return released === undefined
    ? undefined
    : (options.now - Date.parse(released)) / DAY_MS
}

export async function runRollout(
  api: PlayApi,
  options: RolloutOptions,
  output: Output,
): Promise<number> {
  try {
    const edit = await api.openEdit()
    const track = await api.getTrack(edit)
    const staged = (track.releases ?? []).find(
      release => release.status === 'inProgress',
    )
    const name = staged?.name ?? ''
    const age = ageInDays(options, name)
    if (!staged || age === undefined || age < options.minDays) {
      await api.discard(edit)
      output.log(
        staged
          ? `${name || 'The staged release'} stays at ${staged.userFraction} until it is ${options.minDays} days old.`
          : 'No staged Play release to complete.',
      )
      return 0
    }
    await api.putTrack(edit, completed(track, name))
    await api.commit(edit)
    output.log(`${name} now rolls out to every Play user.`)
    return 0
  } catch (error) {
    output.error(error instanceof Error ? error.message : String(error))
    return 1
  }
}

// `gh release list --json tagName,publishedAt` writes the release dates.
export function parseReleases(text: string): Record<string, string> {
  const releases = JSON.parse(text) as {
    tagName: string
    publishedAt: string
  }[]
  return Object.fromEntries(
    releases.map(release => [release.tagName, release.publishedAt]),
  )
}

export async function runCommand(
  argv: string[],
  env: Record<string, string | undefined>,
  makeApi: (account: ServiceAccount) => Promise<PlayApi> = httpPlayApi,
  now: () => number = Date.now,
  output: Output = console,
): Promise<number> {
  const flag = argv.indexOf('--releases')
  const file = flag === -1 ? undefined : argv[flag + 1]
  const json = env.PLAY_SERVICE_ACCOUNT
  const daysFlag = argv.indexOf('--min-days')
  const minDays = daysFlag === -1 ? 3 : Number(argv[daysFlag + 1])
  if (!file || !json || !(minDays >= 0)) {
    output.error(
      'Needs --releases <file>, PLAY_SERVICE_ACCOUNT and a --min-days of 0 or more',
    )
    return 1
  }
  const options = {
    releasedAt: parseReleases(readFileSync(file, 'utf8')),
    now: now(),
    minDays,
  }
  try {
    const api = await makeApi(JSON.parse(json) as ServiceAccount)
    return await runRollout(api, options, output)
  } catch (error) {
    output.error(error instanceof Error ? error.message : String(error))
    return 1
  }
}

// Runs as `node src/lib/store/play-rollout.ts --releases <file>`, so it
// imports nothing through the `@/` alias that only the bundler resolves.
const entry = process.argv[1]
if (entry && path.resolve(entry) === fileURLToPath(import.meta.url)) {
  void runCommand(process.argv.slice(2), process.env).then(code => {
    process.exitCode = code
  })
}
