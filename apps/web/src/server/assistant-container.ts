import {
  makeAssistantTools,
  makeBookingAssistantTools,
  makeClearAssistantHistory,
  makeGetAssistantHistory,
  makeGetWhatsappChannel,
  makeHandleInAppMessage,
  makeHandleInboundWhatsApp,
  makeSetAssistantProfile,
  makeStartWhatsappPairing,
  type ChannelIdentityRepository,
  type Clock,
  type CodeGenerator,
  type ConversationStore,
  type EntitlementService,
  type IdGenerator,
  type Logger,
  type MessagingChannel,
  type Transcriber,
  type TurnLock,
  type UserRepository,
  type VisionReader,
  type WeatherProvider,
  type WhatsappSessionWindow,
} from '@lifedeck/application'
import {
  createAgentRunner,
  createPairingGuessLimiter,
  createPendingActionStore,
  type AssistantModelConfig,
  type UpstashConfig,
} from '@lifedeck/infrastructure'
import { isFeatureEnabled } from '@/server/api/features'
import { buildAssistantTracer } from '@/server/assistant-tracer'
import { type BillingContainer } from '@/server/billing-container'
import { type BookingContainer } from '@/server/booking-container'

type ToolDependencies = Parameters<typeof makeAssistantTools>[0]

export type AssistantDependencies = {
  models: AssistantModelConfig
  redis: UpstashConfig
  users: UserRepository
  channelIdentities: ChannelIdentityRepository
  conversations: ConversationStore
  messaging: MessagingChannel
  whatsappSession: WhatsappSessionWindow
  turnLock: TurnLock
  transcriber: Transcriber
  visionReader: VisionReader
  weather: WeatherProvider
  entitlements: EntitlementService
  consumeCredits: BillingContainer['consumeCredits']
  refundCredits: BillingContainer['refundCredits']
  codes: CodeGenerator
  ids: IdGenerator
  clock: Clock
  logger: Logger
  appUrl: string
  booking: BookingContainer
  // The use cases of the other contexts the assistant can call as tools.
  tools: Omit<
    ToolDependencies,
    'users' | 'clock' | 'weather' | 'setAssistantProfile' | 'booking'
  >
}

export function buildAssistant({
  models,
  redis,
  users,
  channelIdentities,
  conversations,
  messaging,
  whatsappSession,
  turnLock,
  transcriber,
  visionReader,
  weather,
  entitlements,
  consumeCredits,
  refundCredits,
  codes,
  ids,
  clock,
  logger,
  appUrl,
  booking,
  tools,
}: AssistantDependencies) {
  const setAssistantProfile = makeSetAssistantProfile({ users })
  const agent = createAgentRunner(
    makeAssistantTools({
      ...tools,
      users,
      clock,
      weather,
      setAssistantProfile,
      booking: makeBookingAssistantTools({
        users,
        clock,
        appUrl,
        getBookingSetup: booking.getSetup,
        listBookingClients: booking.listClients,
        upsertBookingClient: booking.upsertClient,
        listHostBookingSlots: booking.listHostSlots,
        listBookings: booking.listBookings,
        createBookingForClient: booking.createForClient,
        cancelBooking: booking.cancel,
        rescheduleBooking: booking.reschedule,
        bookingSeries: booking.series,
      }),
    }),
    models,
    {
      disabled: isFeatureEnabled('booking') ? [] : ['booking'],
      pendingActions: createPendingActionStore(redis),
      tracer: buildAssistantTracer(),
    },
  )
  const turn = {
    entitlements,
    consumeCredits,
    refundCredits,
    agent,
    conversations,
    transcriber,
    visionReader,
    logger,
    turnLock,
  }

  return {
    setAssistantProfile,
    getAssistantHistory: makeGetAssistantHistory({ conversations }),
    clearAssistantHistory: makeClearAssistantHistory({ conversations }),
    startWhatsappPairing: makeStartWhatsappPairing({
      channelIdentities,
      codes,
      ids,
      clock,
    }),
    getWhatsappChannel: makeGetWhatsappChannel({ channelIdentities }),
    handleInboundWhatsApp: makeHandleInboundWhatsApp({
      ...turn,
      channelIdentities,
      users,
      messaging,
      clock,
      whatsappSession,
      pairingGuesses: createPairingGuessLimiter(redis),
    }),
    handleInAppMessage: makeHandleInAppMessage(turn),
  }
}

export type AssistantContainer = ReturnType<typeof buildAssistant>
