import * as Sentry from '@sentry/nextjs'
import { scrubEvent, scrubTransaction } from '@/lib/redact'
import { assertProductionEnv } from '@/server/env'
import { appConfig } from '@/server/config'

export async function register() {
  assertProductionEnv()
  const dsn = appConfig().sentryDsn
  if (!dsn) {
    return
  }
  if (
    process.env.NEXT_RUNTIME === 'nodejs' ||
    process.env.NEXT_RUNTIME === 'edge'
  ) {
    Sentry.init({
      dsn,
      tracesSampleRate: 0.1,
      enabled: process.env.NODE_ENV === 'production',
      beforeSend: scrubEvent,
      beforeSendTransaction: scrubTransaction,
    })
  }
}

export const onRequestError = Sentry.captureRequestError
