import type { AuditAction, AuditLog } from '@/ports/audit-log'
import type { Clock } from '@/ports/clock'
import type { IdGenerator } from '@/ports/id-generator'
import type { Logger } from '@/ports/logger'

type Dependencies = {
  auditLog: AuditLog
  ids: IdGenerator
  clock: Clock
  logger: Logger
}

export type AuditSubject = {
  userId: string | null
  metadata?: Record<string, string>
}

type Failure<Args> = {
  action: AuditAction
  subjectOf: (args: Args, error: unknown) => AuditSubject
}

// The code a use case failed with, which is safe to store: never the message,
// which can quote what the caller typed.
export function failureReason(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code
  return typeof code === 'string' ? code : 'UNEXPECTED'
}

// Wraps a use case so that its success leaves an audit event, and its failure
// too when one is named. The use case is not changed, and an audit write that
// fails is logged, never thrown: losing the trail must not undo or hide an
// action that already happened.
export function makeAudited({ auditLog, ids, clock, logger }: Dependencies) {
  async function record(
    action: AuditAction,
    subject: AuditSubject,
  ): Promise<void> {
    try {
      await auditLog.record({
        id: ids.generate(),
        action,
        occurredAt: clock.now(),
        ...subject,
      })
    } catch (error) {
      logger.error('audit write failed', { action, error: String(error) })
    }
  }

  function audited<Args extends unknown[], Result>(
    action: AuditAction,
    subjectOf: (result: NoInfer<Result>, args: NoInfer<Args>) => AuditSubject,
    run: (...args: Args) => Promise<Result>,
    failure?: Failure<NoInfer<Args>>,
  ): (...args: Args) => Promise<Result> {
    return async (...args) => {
      const result = await run(...args).catch(async (error: unknown) => {
        if (failure) {
          await record(failure.action, failure.subjectOf(args, error))
        }
        throw error
      })
      await record(action, subjectOf(result, args))
      return result
    }
  }

  return Object.assign(audited, { record })
}

export type Audited = ReturnType<typeof makeAudited>
