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

type Subject = { userId: string | null; metadata?: Record<string, string> }

// Wraps a use case so that its success leaves an audit event. The use case is
// not changed, and an audit write that fails is logged, never thrown: losing
// the trail must not undo or hide an action that already happened.
export function makeAudited({ auditLog, ids, clock, logger }: Dependencies) {
  return function audited<Args extends unknown[], Result>(
    action: AuditAction,
    subjectOf: (result: NoInfer<Result>, args: NoInfer<Args>) => Subject,
    run: (...args: Args) => Promise<Result>,
  ): (...args: Args) => Promise<Result> {
    return async (...args) => {
      const result = await run(...args)
      try {
        await auditLog.record({
          id: ids.generate(),
          action,
          occurredAt: clock.now(),
          ...subjectOf(result, args),
        })
      } catch (error) {
        logger.error('audit write failed', { action, error: String(error) })
      }
      return result
    }
  }
}

export type Audited = ReturnType<typeof makeAudited>
