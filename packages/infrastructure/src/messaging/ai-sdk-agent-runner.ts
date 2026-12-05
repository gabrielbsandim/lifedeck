import { randomUUID } from 'node:crypto'
import { generateText, stepCountIs, type LanguageModel } from 'ai'
import type { ModelMessage } from 'ai'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import {
  CLAIM_CORRECTION,
  PROMPT_VERSION,
  buildSystemPrompt,
} from '@/messaging/assistant-prompt'
import {
  NO_TRACER,
  startTurnTrace,
  type TurnTrace,
} from '@/messaging/agent-trace'
import { withModelErrors } from '@/messaging/model-errors'
import { buildAssistantToolset } from '@/messaging/assistant-toolset'
import {
  claimsUnbackedAction,
  collectActions,
  collectPerformedToolNames,
  collectRecordedActions,
  collectToolNames,
  renderTurn,
  stripActionLog,
} from '@/messaging/turn-outcome'
import {
  fenceToolOutputs,
  pictureTurn,
  stripMarks,
  unfence,
  wrapTools,
} from '@/messaging/untrusted-text'
import {
  MAX_MODEL_RETRIES,
  MAX_OUTPUT_TOKENS,
  TURN_DEADLINE_MS,
  capToolResult,
} from '@/messaging/turn-limits'
import type { Entitlement } from '@lifedeck/domain'
import {
  BOOKING_TOOLS,
  InMemoryPendingActionStore,
  TOOL_ENTITLEMENTS,
  gateTools,
  makeConfirmationGate,
  type AgentReply,
  type AgentRunInput,
  type AgentRunner,
  type AgentTracer,
  type AssistantTools,
  type ConfirmationGate,
  type PendingActionStore,
} from '@lifedeck/application'

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'
const DEFAULT_OPENAI_MODEL = 'gpt-6-luna'
const DEFAULT_GEMINI_PRO_MODEL = 'gemini-3-pro-preview'

// Tool-calling rounds allowed in one turn. Enough for a read, a handful of
// mutations and the closing sentence, so a message reporting several things at
// once ("passeamos com a Rhaenyra e fomos ao mercado") completes.
const MAX_STEPS = 10

class StubAgentRunner implements AgentRunner {
  async run(input: AgentRunInput): Promise<AgentReply> {
    return {
      text: `I received: "${input.message ?? '[voice message]'}". The assistant is not fully configured yet.`,
    }
  }
}

function userMessageOf(input: AgentRunInput): ModelMessage {
  if (input.audio) {
    return {
      role: 'user',
      content: [
        {
          type: 'text',
          text: 'The user sent this as a voice message. Understand what they said and act on it.',
        },
        {
          type: 'file',
          data: input.audio.data,
          mediaType: input.audio.mimeType,
        },
      ],
    }
  }
  if (input.picture !== undefined) {
    return { role: 'user', content: pictureTurn(input.picture) }
  }
  return { role: 'user', content: input.message ?? '' }
}

export class AiSdkAgentRunner implements AgentRunner {
  constructor(
    private readonly flashModel: LanguageModel,
    private readonly proModel: LanguageModel,
    private readonly tools: AssistantTools,
    private readonly disabled: readonly Entitlement[] = [],
    // Voice notes stay on a model proven to understand audio while the main
    // model is one the audio path was never evaluated on.
    private readonly audioModel?: LanguageModel,
    // Lives as long as the runner. Production passes the shared Redis store,
    // since the confirming turn can land on another instance.
    pendingActions: PendingActionStore = new InMemoryPendingActionStore(),
    private readonly tracer: AgentTracer = NO_TRACER,
    // Another provider's model, tried once when the first one fails before
    // anything was done.
    private readonly fallbackModel?: LanguageModel,
  ) {
    this.confirmed = makeConfirmationGate({
      pendingActions,
      clock: { now: () => new Date() },
    })
  }

  private readonly confirmed: ConfirmationGate

  private toolsFor(userId: string) {
    return buildAssistantToolset(this.tools, userId)
  }

  private async systemPromptFor(
    userId: string,
    tools: Record<string, unknown>,
  ): Promise<string> {
    return buildSystemPrompt(await this.tools.getContext(userId), {
      booking: BOOKING_TOOLS.some(name => name in tools),
    })
  }

  async run(input: AgentRunInput): Promise<AgentReply> {
    return withModelErrors(() => this.runTurn(input))
  }

  private async runTurn(input: AgentRunInput): Promise<AgentReply> {
    // One id per run, so the claim-correction retry below is the same turn
    // and cannot confirm what the first attempt proposed.
    const turn = { userId: input.userId, turnId: randomUUID() }
    const trace = startTurnTrace(this.tracer, turn.turnId)
    let ok = false
    try {
      const reply = await this.tracedTurn(input, turn, trace)
      ok = true
      return reply
    } finally {
      trace.end(ok)
    }
  }

  private async tracedTurn(
    input: AgentRunInput,
    turn: { userId: string; turnId: string },
    trace: TurnTrace,
  ): Promise<AgentReply> {
    // A voice note goes in as audio the model understands directly, with the
    // full assistant context in the system prompt — so it disambiguates domain
    // words (e.g. "checkout") far better than a context-free transcription.
    const userMessage = userMessageOf(input)
    const messages: ModelMessage[] = [
      ...input.history.map(renderTurn),
      userMessage,
    ]
    const tierModel = input.model === 'pro' ? this.proModel : this.flashModel
    const model = (input.audio && this.audioModel) || tierModel
    // A voice note stays where audio was evaluated: no second provider for it.
    const spare = input.audio ? undefined : this.fallbackModel
    const state = { model, toolsRun: 0 }
    const providerOptions = {
      openai: { reasoningEffort: reasoningEffortFor(input.entitlements ?? []) },
    }
    const gated = gateTools(
      this.toolsFor(input.userId),
      input.entitlements ?? [],
      TOOL_ENTITLEMENTS,
      this.disabled,
    )
    const fenced = fenceToolOutputs(
      wrapTools(gated, async (_name, args, run, options) =>
        capToolResult(await run(args, options)),
      ),
    )
    const tools = trace.tools(
      wrapTools(fenced, (name, args, run, options) => {
        state.toolsRun += 1
        input.onProgress?.({ tool: name })
        const clean = unfence(args)
        return this.confirmed(turn, name, clean, async () =>
          run(clean, options),
        )
      }),
    )
    const system = await this.systemPromptFor(input.userId, tools)
    // One deadline for the whole turn, the corrective retry and the closing
    // call included: past it the caller refunds the credit and frees the lock.
    const limits = {
      abortSignal: AbortSignal.timeout(TURN_DEADLINE_MS),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      maxRetries: MAX_MODEL_RETRIES,
    }
    const attempt = (systemPrompt: string) =>
      generateText({
        model: state.model,
        system: systemPrompt,
        messages,
        tools,
        providerOptions,
        ...limits,
        // A turn that handles two reported activities can legitimately take a
        // read, two actions and the closing sentence; five steps cut those off
        // halfway, leaving the work half done.
        stopWhen: stepCountIs(MAX_STEPS),
        onStepFinish: trace.step,
      })
    // Redoing a turn after a tool ran could do the same thing twice, so the
    // second provider only gets a turn in which nothing has happened yet.
    const run = async (systemPrompt: string) => {
      try {
        return await attempt(systemPrompt)
      } catch (error) {
        const usable =
          spare !== undefined &&
          state.model !== spare &&
          state.toolsRun === 0 &&
          !limits.abortSignal.aborted
        if (!usable) {
          throw error
        }
        state.model = spare
        return attempt(systemPrompt)
      }
    }

    const fallbackMark = () => (state.model === spare ? { fallback: true } : {})

    // Gemini sometimes ends a turn on the tool result with no words, which left
    // a read like "quais são minhas listas?" answered by the bare "Done." copy.
    const closingText = async (
      result: Awaited<ReturnType<typeof run>>,
      systemPrompt: string,
    ) => {
      if (result.text.trim() || collectToolNames(result.steps).length === 0) {
        return stripActionLog(stripMarks(result.text))
      }
      const closing = await generateText({
        model: state.model,
        system: systemPrompt,
        messages: [...messages, ...(result.response?.messages ?? [])],
        tools,
        providerOptions,
        toolChoice: 'none',
        ...limits,
        onStepFinish: trace.step,
      })
      return stripActionLog(stripMarks(closing.text))
    }

    const result = await run(system)
    const toolCalls = collectToolNames(result.steps)
    const performed = collectPerformedToolNames(result.steps)
    if (!claimsUnbackedAction(result.text, performed)) {
      return {
        text: await closingText(result, system),
        actions: collectActions(result.steps),
        recorded: collectRecordedActions(result.steps),
        toolCalls,
        promptVersion: PROMPT_VERSION,
        ...fallbackMark(),
      }
    }

    // The reply announces work nothing performed. Nothing was mutated, so the
    // turn can simply be redone with the discrepancy pointed out.
    const retrySystem = `${system}\n${CLAIM_CORRECTION}`
    const retry = await run(retrySystem)
    const retryToolCalls = collectToolNames(retry.steps)
    return {
      text: await closingText(retry, retrySystem),
      actions: collectActions(retry.steps),
      recorded: collectRecordedActions(retry.steps),
      toolCalls: retryToolCalls,
      promptVersion: PROMPT_VERSION,
      ...fallbackMark(),
      // Still unbacked after the correction: the caller logs it, since a second
      // empty confirmation is a real defect and otherwise invisible.
      unverifiedClaim: claimsUnbackedAction(
        retry.text,
        collectPerformedToolNames(retry.steps),
      ),
    }
  }
}

// `disabled` switches off entitlements whose feature flag is off, so a plan that
// grants booking still gets no booking tools before the feature launches.
// Entitlements are cumulative per plan, so `calendarSync` covers pro and premium.
// Premium stays on medium, which is enough for the assistant. Providers without
// the option ignore it.
export function reasoningEffortFor(
  entitlements: readonly Entitlement[],
): 'low' | 'medium' {
  return entitlements.includes('calendarSync') ? 'medium' : 'low'
}

export type AssistantModelConfig = {
  geminiApiKey?: string
  geminiModelId?: string
  geminiProModelId?: string
  openaiApiKey?: string
  openaiModelId?: string
  gatewayModel?: string
}

export function createAgentRunner(
  tools: AssistantTools,
  config: AssistantModelConfig,
  options: {
    disabled?: readonly Entitlement[]
    pendingActions?: PendingActionStore
    tracer?: AgentTracer
  } = {},
): AgentRunner {
  const disabled = options.disabled ?? []
  const { pendingActions, tracer } = options
  const google = config.geminiApiKey
    ? createGoogleGenerativeAI({ apiKey: config.geminiApiKey })
    : undefined
  const flashId = config.geminiModelId ?? DEFAULT_GEMINI_MODEL
  if (config.openaiApiKey) {
    const openai = createOpenAI({ apiKey: config.openaiApiKey })
    const model = openai(config.openaiModelId ?? DEFAULT_OPENAI_MODEL)
    // Gemini covers two jobs here: voice notes, and a turn OpenAI failed.
    const gemini = google?.(flashId)
    return new AiSdkAgentRunner(
      model,
      model,
      tools,
      disabled,
      gemini,
      pendingActions,
      tracer,
      gemini,
    )
  }
  if (google) {
    const proId = config.geminiProModelId ?? DEFAULT_GEMINI_PRO_MODEL
    return new AiSdkAgentRunner(
      google(flashId),
      google(proId),
      tools,
      disabled,
      undefined,
      pendingActions,
      tracer,
    )
  }
  const model = config.gatewayModel
  if (model) {
    return new AiSdkAgentRunner(
      model,
      model,
      tools,
      disabled,
      undefined,
      pendingActions,
      tracer,
    )
  }
  return new StubAgentRunner()
}
