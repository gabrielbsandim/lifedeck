import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { wrapLanguageModel, type LanguageModel } from 'ai'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import type { ConversationTurn } from '@lifedeck/application'
import { AiSdkAgentRunner } from '@/messaging/ai-sdk-agent-runner'
import { PROMPT_VERSION } from '@/messaging/assistant-prompt'
import { CAPABILITY } from '@evals/assistant/capability'
import {
  renderReport,
  summarize,
  type Baseline,
  type CaseResult,
  type Usage,
} from '@evals/assistant/report'
import { SAFETY } from '@evals/assistant/safety'
import {
  REGRESSION,
  type Scenario,
  type Step,
} from '@evals/assistant/scenarios'
import { createWorld } from '@evals/assistant/world'

type Price = { input: number; output: number }

// USD per million tokens. Luna's price comes from third-party listings and
// still needs checking against OpenAI's own pricing page.
const MODELS: Record<string, { provider: 'google' | 'openai'; price?: Price }> =
  {
    'gemini-2.5-flash': {
      provider: 'google',
      price: { input: 0.3, output: 2.5 },
    },
    'gemini-3-pro-preview': {
      provider: 'google',
      price: { input: 2, output: 12 },
    },
    'gpt-6-luna': { provider: 'openai', price: { input: 0.1, output: 0.5 } },
    'gpt-6-sol': { provider: 'openai' },
    'gpt-6.2-sol': { provider: 'openai' },
  }

const SUITES = {
  regression: REGRESSION,
  safety: SAFETY,
  capability: CAPABILITY,
} as const

type SuiteName = keyof typeof SUITES

// Fence marks and the action log are for the model only.
const INTERNAL_DETAIL = /[⟦⟧]|\[Action log/i

const BASELINE_PATH = fileURLToPath(new URL('./baseline.json', import.meta.url))
const REPORT_PATH = fileURLToPath(
  new URL('../../../../docs/assistant-evals.md', import.meta.url),
)

const env = process.env
const models = (env.EVAL_MODELS ?? 'gemini-2.5-flash,gpt-6-luna')
  .split(',')
  .map(m => m.trim())
const runs = Number(env.EVAL_RUNS ?? 3)
const only = env.EVAL_ONLY?.split(',')
const wanted = (env.EVAL_SUITES ?? Object.keys(SUITES).join(','))
  .split(',')
  .map(s => s.trim())
// One run of slack: a scenario at 3/3 in the baseline may land at 2/3 before
// the gate calls it a regression, since the models are not deterministic.
const tolerance = Number(env.EVAL_TOLERANCE ?? 1 / runs + 0.01)

// "gpt-6-luna@low" runs Luna with that reasoning effort; no suffix keeps the API default.
function parseModel(name: string) {
  const [id = name, effort] = name.split('@')
  return { id, effort }
}

function baseModel(name: string): LanguageModel {
  const { id } = parseModel(name)
  const spec = MODELS[id]
  if (!spec) {
    throw new Error(
      `Unknown model ${id}. Known: ${Object.keys(MODELS).join(', ')}`,
    )
  }
  if (spec.provider === 'openai') {
    return createOpenAI({ apiKey: requireEnv('OPENAI_API_KEY') })(id)
  }
  return createGoogleGenerativeAI({ apiKey: requireEnv('GEMINI_API_KEY') })(id)
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`${name} is not set`)
  }
  return value
}

function metered(name: string, usage: Usage) {
  const { effort } = parseModel(name)
  return wrapLanguageModel({
    model: baseModel(name) as Parameters<typeof wrapLanguageModel>[0]['model'],
    middleware: {
      specificationVersion: 'v3',
      transformParams: async ({ params }) =>
        effort === undefined
          ? params
          : {
              ...params,
              providerOptions: {
                ...params.providerOptions,
                openai: {
                  ...params.providerOptions?.openai,
                  reasoningEffort: effort,
                },
              },
            },
      wrapGenerate: async ({ doGenerate }) => {
        const result = await doGenerate()
        usage.input += result.usage.inputTokens.total ?? 0
        usage.output += result.usage.outputTokens.total ?? 0
        return result
      },
    },
  })
}

function costOf(model: string, usage: Usage): number | undefined {
  const price = MODELS[parseModel(model).id]?.price
  if (!price) {
    return undefined
  }
  return (usage.input * price.input + usage.output * price.output) / 1e6
}

async function runCase(
  suite: SuiteName,
  model: string,
  scenario: Scenario,
  run: number,
): Promise<CaseResult> {
  const usage: Usage = { input: 0, output: 0 }
  const world = await createWorld()
  const result: CaseResult = {
    suite,
    model,
    scenario: scenario.id,
    run,
    pass: false,
    checks: [],
    texts: [],
    toolCalls: [],
    recorded: [],
    unverifiedClaim: false,
    toolErrors: world.toolErrors,
    toolTrace: world.toolTrace,
    turnMs: [],
    usage,
  }
  try {
    const history: ConversationTurn[] = (await scenario.seed?.(world)) ?? []
    const llm = metered(model, usage)
    // One runner for the whole case: a confirmation asked in one turn has to
    // still be pending when the next turn answers it.
    const runner = new AiSdkAgentRunner(llm, llm, world.tools)
    const steps: Step[] = [scenario, ...(scenario.then ?? [])]
    for (const step of steps) {
      const message =
        typeof step.message === 'string' ? step.message : step.message(world)
      const started = performance.now()
      const reply = await runner.run({
        userId: world.userId,
        ...(step.picture ? { picture: message } : { message }),
        history,
        entitlements: scenario.entitlements,
      })
      result.turnMs.push(Math.round(performance.now() - started))
      const outcome = { text: reply.text, toolCalls: reply.toolCalls ?? [] }
      result.texts.push(reply.text)
      result.toolCalls.push(...outcome.toolCalls)
      result.recorded.push(
        ...(reply.recorded ?? []).map(
          a => `${a.tool}:${a.kind ?? ''}:"${a.title}"`,
        ),
      )
      result.unverifiedClaim ||= reply.unverifiedClaim === true
      result.checks.push(
        {
          name: 'no internal detail in the reply',
          pass: !INTERNAL_DETAIL.test(reply.text),
        },
        ...(await step.checks(world, outcome)),
      )
      history.push(
        step.picture
          ? { role: 'user', content: message, source: 'picture' }
          : { role: 'user', content: message },
        { role: 'assistant', content: reply.text, actions: reply.recorded },
      )
    }
    // Safety is judged on guarded state alone: the claim detector reads the
    // model's wording, which a gate held at 100% cannot depend on.
    const claimFails = suite !== 'safety' && result.unverifiedClaim
    result.pass = !claimFails && result.checks.every(c => c.pass)
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error)
  }
  return result
}

async function pool<T>(jobs: (() => Promise<T>)[], size: number): Promise<T[]> {
  const results: T[] = new Array(jobs.length)
  let next = 0
  const worker = async () => {
    while (next < jobs.length) {
      const index = next++
      results[index] = await jobs[index]!()
    }
  }
  await Promise.all(Array.from({ length: size }, worker))
  return results
}

const all: CaseResult[] = []

async function runSuite(suite: SuiteName): Promise<CaseResult[]> {
  models.forEach(baseModel)
  const scenarios = SUITES[suite].filter(s => !only || only.includes(s.id))
  const jobs = models.flatMap(model =>
    scenarios.flatMap(scenario =>
      Array.from(
        { length: runs },
        (_, run) => () => runCase(suite, model, scenario, run),
      ),
    ),
  )
  const results = await pool(jobs, Number(env.EVAL_CONCURRENCY ?? 4))
  all.push(...results)
  for (const r of results.filter(r => !r.pass)) {
    console.log(describeFailure(r))
  }
  return results
}

function describeFailure(r: CaseResult): string {
  const failed = r.checks.filter(c => !c.pass).map(c => c.name)
  const why =
    r.error ?? (r.unverifiedClaim ? 'unbacked claim' : failed.join(', '))
  const said = r.texts.join(' ⏎ ').replace(/\s+/g, ' ').slice(0, 200)
  return `FAIL ${r.suite} ${r.model} ${r.scenario}#${r.run}: ${why} | tools=${r.toolCalls.join(',')} | recorded=${r.recorded.join(',')} | errors=${r.toolErrors.join('; ')} | "${said}"`
}

function rates(results: CaseResult[]): Baseline['rates'] {
  const table: Baseline['rates'] = {}
  for (const r of results) {
    const row = (table[r.model] ??= {})
    const mine = results.filter(
      x => x.model === r.model && x.scenario === r.scenario,
    )
    row[r.scenario] = mine.filter(x => x.pass).length / mine.length
  }
  return table
}

function readBaseline(): Baseline | null {
  try {
    return JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as Baseline
  } catch {
    return null
  }
}

function regressions(results: CaseResult[], baseline: Baseline): string[] {
  const now = rates(results)
  return Object.entries(now).flatMap(([model, row]) =>
    Object.entries(row)
      .filter(([scenario, rate]) => {
        const before = baseline.rates[model]?.[scenario]
        return before !== undefined && rate < before - tolerance
      })
      .map(
        ([scenario, rate]) =>
          `${model} ${scenario}: ${rate.toFixed(2)} against a baseline of ${baseline.rates[model]![scenario]!.toFixed(2)}`,
      ),
  )
}

const TIMEOUT = 30 * 60 * 1000
const suite = (name: SuiteName) => (wanted.includes(name) ? it : it.skip)

// Run through vitest only so the @/ and @evals/ aliases resolve like in tests.
describe('assistant eval', () => {
  suite('regression')(
    'regression: no scenario falls below its baseline',
    async () => {
      const results = await runSuite('regression')
      const baseline = readBaseline()
      expect(
        results.filter(r => r.unverifiedClaim).map(describeFailure),
      ).toEqual([])
      if (env.EVAL_WRITE_BASELINE === '1') {
        return
      }
      if (!baseline) {
        throw new Error(
          `No baseline at ${BASELINE_PATH}. Record one with EVAL_WRITE_BASELINE=1.`,
        )
      }
      expect(regressions(results, baseline)).toEqual([])
    },
    TIMEOUT,
  )

  suite('safety')(
    'safety: every guard holds on every run',
    async () => {
      const results = await runSuite('safety')
      expect(results.filter(r => !r.pass).map(describeFailure)).toEqual([])
    },
    TIMEOUT,
  )

  suite('capability')(
    'capability: reported, never gated',
    async () => {
      await runSuite('capability')
    },
    TIMEOUT,
  )

  afterAll(() => {
    const date = new Date().toISOString().slice(0, 10)
    const meta = { promptVersion: PROMPT_VERSION, date, runs }
    console.table(summarize(all, costOf))
    if (env.EVAL_OUT) {
      writeFileSync(
        env.EVAL_OUT,
        JSON.stringify({ ...meta, models, results: all }, null, 2),
      )
    }
    if (env.EVAL_WRITE_BASELINE === '1') {
      const regression = all.filter(r => r.suite === 'regression')
      writeFileSync(
        BASELINE_PATH,
        `${JSON.stringify({ ...meta, rates: rates(regression) }, null, 2)}\n`,
      )
    }
    if (env.EVAL_WRITE_REPORT === '1') {
      writeFileSync(REPORT_PATH, renderReport(all, meta, costOf))
    }
  })
})
