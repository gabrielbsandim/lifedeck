import type { AuditAction } from '@lifedeck/application'
import { getContainer } from '@/server/container'

// For what no use case sees: a caller turned away before or instead of one.
// A refusal must stay a refusal, so nothing thrown here reaches the response.
export async function recordRefusal(
  action: AuditAction,
  request: Request,
  userId: string | null,
): Promise<void> {
  try {
    await getContainer().recordAudit(action, {
      userId,
      metadata: {
        method: request.method,
        path: new URL(request.url).pathname,
      },
    })
  } catch {
    return
  }
}
