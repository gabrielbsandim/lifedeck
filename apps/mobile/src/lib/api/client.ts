// The native transport authenticates with the session JWT as a Bearer header
// (from SecureStore) and resolves paths against the full API base. Cookies are
// omitted: Android's fetch keeps the guest cookie, which outlived a sign-in.
import { getLocales } from 'expo-localization'
import { createApiClient } from '@lifedeck/client'
import { API_BASE_URL } from '@/lib/api/config'
import { getSessionToken } from '@/lib/api/session-token'

const client = createApiClient({
  baseUrl: API_BASE_URL,
  getLocale: () => getLocales()[0]?.languageTag ?? 'en',
  getToken: getSessionToken,
  credentials: 'omit',
})

export const apiRequest = client.request
export const apiRequestPage = client.requestPage
export const apiRequestWithProgress = client.requestWithProgress

export { ApiError, type ApiPage } from '@lifedeck/client'
