// Every failure a use case raises on purpose. The code is the contract with
// the delivery layer, which maps it to a transport status in one place.
export abstract class ApplicationError extends Error {
  abstract readonly code: string

  constructor(message: string) {
    super(message)
    this.name = new.target.name
  }

  get details(): unknown {
    return undefined
  }
}

export class NotFoundError extends ApplicationError {
  readonly code = 'NOT_FOUND'

  constructor(resource: string) {
    super(`${resource} was not found.`)
  }
}

export class ForbiddenError extends ApplicationError {
  readonly code = 'FORBIDDEN'

  constructor(resource: string) {
    super(`You are not allowed to modify this ${resource}.`)
  }
}

// Raised when the user sends voice/image but no multimodal model is configured
// (no GEMINI_API_KEY). We surface this loudly instead of feeding a placeholder
// like "[voice message received]" to the assistant, which read as a silent bug.
export class MediaUnderstandingUnavailableError extends ApplicationError {
  readonly code = 'MEDIA_UNAVAILABLE'

  constructor(readonly kind: 'audio' | 'image') {
    super(`No model is configured to understand ${kind} messages.`)
  }
}

// AI is metered per account, and a guest account costs nothing to make: a
// guest would mint fresh credits at will.
export class RegistrationRequiredError extends ApplicationError {
  readonly code = 'REGISTRATION_REQUIRED'

  constructor() {
    super('Create an account to use AI features.')
  }
}

export class QuotaExceededError extends ApplicationError {
  readonly code = 'QUOTA_EXCEEDED'

  constructor(
    readonly window: 'fiveHour' | 'weekly',
    readonly limit: number,
    readonly used: number,
  ) {
    super(
      `AI usage limit reached for the ${
        window === 'fiveHour' ? '5-hour' : 'weekly'
      } window.`,
    )
  }

  override get details() {
    return { window: this.window, limit: this.limit, used: this.used }
  }
}

// The bookings_no_overlap exclusion constraint fired: another booking took
// the slot between the slot check and the insert.
export class SlotTakenError extends ApplicationError {
  readonly code = 'SLOT_TAKEN'

  constructor() {
    super('That time was just booked. Pick another slot.')
  }
}

export class InvalidIdentityTokenError extends ApplicationError {
  readonly code = 'UNAUTHORIZED'

  constructor() {
    super('The sign-in token is invalid.')
  }
}

// The provider account cannot host calls through its API: a personal
// Microsoft account has no Graph online meetings, only work or school ones.
export class UnsupportedVideoAccountError extends ApplicationError {
  readonly code = 'UNSUPPORTED_ACCOUNT'

  constructor(message = 'This account cannot create calls.') {
    super(message)
  }
}

// The model answered, but not with something the use case can use. Kept apart
// from VALIDATION_ERROR so the caller is not told its own payload was wrong.
export class ModelOutputError extends ApplicationError {
  readonly code = 'MODEL_OUTPUT_INVALID'

  constructor() {
    super('The model returned an unusable answer. Try again.')
  }
}

// A webhook whose signature or token does not check out. Answered with a 401
// so the provider retries and alerts, instead of a 200 that drops the event.
export class WebhookSignatureError extends ApplicationError {
  readonly code = 'UNAUTHORIZED'

  constructor() {
    super('The webhook signature is invalid.')
  }
}

// The provider refused the call for volume, not for content. Adapters raise it
// so use cases never have to read a provider's status code or wording.
export class ModelRateLimitedError extends ApplicationError {
  readonly code = 'MODEL_RATE_LIMITED'

  constructor(options?: ErrorOptions) {
    super('The model is rate limited. Try again shortly.')
    this.cause = options?.cause
  }
}
