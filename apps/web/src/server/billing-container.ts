import { asEntityId } from '@lifedeck/domain'
import {
  makeCancelSubscription,
  makeConsumeCredits,
  makeGetSubscription,
  makeGetUsage,
  makeHandleSubscriptionWebhook,
  makeRefundCredits,
  makeResolvePlanFromSubscription,
  makeStartCheckout,
  makeStartLocalCheckout,
  type BillingCustomerRepository,
  type CheckoutIntentRepository,
  type Clock,
  type EntitlementService,
  type FeatureTrialRepository,
  type IdGenerator,
  type SubscriptionRepository,
  type UsageEventLedger,
  type UsageMeter,
  type UserRepository,
} from '@lifedeck/application'
import {
  AsaasPaymentGateway,
  PlanEntitlementService,
  StripePaymentGateway,
  type StripeSettings,
  type AsaasSettings,
} from '@lifedeck/infrastructure'

export type BillingDependencies = {
  users: UserRepository
  subscriptions: SubscriptionRepository
  checkoutIntents: CheckoutIntentRepository
  billingCustomers: BillingCustomerRepository
  usageEvents: UsageEventLedger
  usageMeter: UsageMeter
  featureTrials: FeatureTrialRepository
  ids: IdGenerator
  clock: Clock
  stripe: StripeSettings
  asaas: AsaasSettings
}

export function buildBilling({
  stripe,
  asaas,
  users,
  subscriptions,
  checkoutIntents,
  billingCustomers,
  usageEvents,
  usageMeter,
  featureTrials,
  ids,
  clock,
}: BillingDependencies) {
  const asaasGateway = new AsaasPaymentGateway(asaas)
  const gateways = {
    asaas: asaasGateway,
    stripe: new StripePaymentGateway(stripe),
  }
  const resolvePlan = makeResolvePlanFromSubscription({ subscriptions, clock })
  const entitlements: EntitlementService = new PlanEntitlementService(
    resolvePlan,
    { repository: featureTrials, clock },
  )
  return {
    // Read by account deletion, which cancels the subscription at its gateway.
    gateways,
    entitlements,
    startCheckout: makeStartCheckout({
      gateways,
      checkoutIntents,
      subscriptions,
      ids,
      clock,
    }),
    handleSubscriptionWebhook: makeHandleSubscriptionWebhook({
      gateways,
      subscriptions,
      checkoutIntents,
      ids,
      clock,
    }),
    startLocalCheckout: makeStartLocalCheckout({
      gateway: asaasGateway,
      users,
      billingCustomers,
      checkoutIntents,
      subscriptions,
      ids,
      clock,
    }),
    getSubscription: makeGetSubscription({ subscriptions }),
    cancelSubscription: makeCancelSubscription({
      gateways,
      subscriptions,
      clock,
    }),
    consumeCredits: makeConsumeCredits({
      usageMeter,
      ledger: usageEvents,
      resolvePlan,
      // An id with no user row is treated as a guest: nothing to bill against.
      isGuest: async userId =>
        (await users.findById(asEntityId(userId)))?.isGuest ?? true,
      ids,
      clock,
    }),
    refundCredits: makeRefundCredits({ usageMeter }),
    getUsage: makeGetUsage({ usageMeter, resolvePlan }),
  }
}

export type BillingContainer = Omit<ReturnType<typeof buildBilling>, 'gateways'>
