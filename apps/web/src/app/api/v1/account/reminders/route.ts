import { getContainer } from '@/server/container'
import { fail, handleError, ok, readJson } from '@/server/api/respond'
import { getUserIdFromRequest } from '@/server/session/session'

export async function PATCH(request: Request) {
  try {
    const userId = await getUserIdFromRequest(request)
    if (!userId) {
      return fail('UNAUTHORIZED', 'Authentication required.', 401)
    }
    const body = await readJson(request)
    const user = await getContainer().setReminderPreferences(userId, body)
    return ok(user)
  } catch (error) {
    return handleError(error)
  }
}
