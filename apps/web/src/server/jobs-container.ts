import type {
  Clock,
  IdGenerator,
  ScheduledJobRepository,
} from '@lifedeck/application'
import {
  NoopJobScheduler,
  OutboxJobQueue,
  QStashJobScheduler,
  createDispatchWatermark,
} from '@lifedeck/infrastructure'
import { log } from '@/server/api/logger'
import type { AppConfig } from '@/server/config'

export type JobsDependencies = {
  scheduledJobs: ScheduledJobRepository
  ids: IdGenerator
  clock: Clock
  jobs: AppConfig['jobs']
  redis: AppConfig['redis']
  appUrl: string
}

const describeError = (error: unknown) => ({
  error: error instanceof Error ? error.message : String(error),
})

export function buildJobs({
  scheduledJobs,
  ids,
  clock,
  jobs: { qstashToken, qstashUrl, cronSecret },
  redis,
  appUrl,
}: JobsDependencies) {
  // Event-driven dispatch: with QStash, each enqueued job gets a wake published
  // at its run time, so the database can suspend between real work. Without a
  // token it degrades to the periodic cron, and publish failures are swallowed.
  const scheduler =
    qstashToken && cronSecret
      ? new QStashJobScheduler({
          baseUrl: qstashUrl,
          token: qstashToken,
          destinationUrl: `${appUrl}/api/v1/internal/dispatch-jobs`,
          forwardAuthorization: `Bearer ${cronSecret}`,
          fetchFn: fetch,
          onError: error =>
            log('warn', 'qstash_schedule_wake_failed', describeError(error)),
        })
      : new NoopJobScheduler()
  // Redis-side mirror of "when is the next job due". The cron reads it before
  // touching Postgres, and it fails open: on any error the sweep runs as before.
  const dispatchWatermark = createDispatchWatermark(redis, error =>
    log('warn', 'dispatch_watermark_failed', describeError(error)),
  )
  return {
    dispatchWatermark,
    jobQueue: new OutboxJobQueue(
      scheduledJobs,
      ids,
      clock,
      scheduler,
      dispatchWatermark,
    ),
  }
}
