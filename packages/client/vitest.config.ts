import { fileURLToPath } from 'node:url'
import { defineConfig, mergeConfig } from 'vitest/config'
import { createVitestConfig } from '@lifedeck/config/vitest/base'

export default mergeConfig(
  defineConfig(
    createVitestConfig({
      environment: 'node',
      coverageExclude: [
        'src/**/*.test.ts',
        'src/**/index.ts',
        'src/testing/**',
      ],
    }),
  ),
  defineConfig({
    test: {
      projects: [
        {
          extends: true,
          test: {
            name: 'node',
            environment: 'node',
            include: ['src/**/*.test.{ts,tsx}'],
            exclude: ['src/hooks/**'],
          },
        },
        {
          extends: true,
          test: {
            name: 'hooks',
            environment: 'jsdom',
            include: ['src/hooks/**/*.test.{ts,tsx}'],
          },
        },
      ],
    },
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
  }),
)
