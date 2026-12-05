import { redactLog } from '@/lib/redact'
import { currentRequestId } from '@/server/api/request-context'

type LogLevel = 'error' | 'warn' | 'info'

type LogFields = Record<string, unknown>

export function log(level: LogLevel, message: string, fields: LogFields = {}) {
  const requestId = currentRequestId()
  const entry = JSON.stringify(
    redactLog({
      level,
      message,
      time: new Date().toISOString(),
      ...(requestId ? { requestId } : {}),
      ...fields,
    }),
  )
  if (level === 'error') {
    console.error(entry)
  } else if (level === 'warn') {
    console.warn(entry)
  } else {
    console.info(entry)
  }
}
