import { defineConfig, mergeConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { createVitestConfig } from '@lifedeck/config/vitest/base'

export default mergeConfig(
  createVitestConfig({
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    coverageInclude: [
      'src/lib/**/*.{ts,tsx}',
      'src/server/**/*.{ts,tsx}',
      // The cron (internal) and assistant-profile route handlers the V3
      // proactive stack builds on. The rest of src/app is still measured out of
      // the gate until its routes are covered.
      'src/app/api/v1/internal/**/*.ts',
      'src/app/api/v1/account/**/*.ts',
      'src/app/api/v1/notifications/**/*.ts',
      'src/app/api/v1/billing/cancel/**/*.ts',
      'src/app/api/v1/billing/checkout/**/*.ts',
      'src/app/api/v1/billing/local-checkout/**/*.ts',
      'src/app/api/v1/billing/subscription/**/*.ts',
      'src/app/api/v1/usage/**/*.ts',
      'src/app/api/v1/digest/**/*.ts',
      'src/app/api/v1/messaging/whatsapp/pairing/**/*.ts',
      'src/app/api/v1/assistant/chat/**/*.ts',
      'src/app/api/v1/sessions/me/**/*.ts',
      'src/app/api/v1/sessions/route.ts',
      'src/app/api/v1/auth/web-handoff/**/*.ts',
      'src/app/api/v1/auth/resend-code/**/*.ts',
      'src/app/api/v1/auth/verify/**/*.ts',
      'src/app/api/v1/auth/apple/**/*.ts',
      'src/app/api/v1/auth/google/**/*.ts',
      'src/app/api/v1/auth/guest-claim/**/*.ts',
      'src/app/api/v1/booking/**/*.ts',
      'src/app/api/v1/public/booking/**/*.ts',
      'src/app/api/v1/analytics/**/*.ts',
      'src/app/api/v1/daily/**/*.ts',
      'src/app/api/v1/habits/**/*.ts',
      'src/app/api/v1/recurring-tasks/**/*.ts',
      'src/app/api/v1/subtasks/**/*.ts',
      'src/app/api/v1/tasks/**/*.ts',
      'src/app/api/v1/lists/**/*.ts',
      'src/app/api/v1/shared/**/*.ts',
      'src/app/api/v1/calendar/apple/**/*.ts',
      'src/app/api/v1/calendar/calcom/**/*.ts',
      'src/app/api/v1/calendar/connections/**/*.ts',
      'src/app/api/v1/calendar/events/**/*.ts',
      'src/app/api/v1/calendar/find-time/**/*.ts',
    ],
    coverageExclude: [
      'src/**/*.test.{ts,tsx}',
      'src/lib/api/test-utils.tsx',
      'src/lib/api/image.ts',
      'src/server/container.ts',
      'src/server/booking-container.ts',
      'src/server/api/openapi.ts',
      'src/lib/i18n/messages-provider.tsx',
    ],
  }),
  defineConfig({
    plugins: [react()],
    test: {
      exclude: ['e2e/**', 'node_modules/**', 'dist/**', '.next/**'],
    },
    resolve: {
      alias: {
        '@': new URL('./src', import.meta.url).pathname,
      },
    },
  }),
)
