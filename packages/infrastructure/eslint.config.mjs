import base from '@lifedeck/config/eslint/base'
import { infrastructureBoundaries } from '@lifedeck/config/eslint/boundaries'

// Adapters take their settings as arguments; the composition root is the only
// reader of the environment. The Prisma client reads NODE_ENV, a run mode.
const noEnvironmentReads = {
  files: ['src/**/*.ts'],
  ignores: ['src/database/prisma-client.ts'],
  rules: {
    'no-restricted-properties': [
      'error',
      {
        object: 'process',
        property: 'env',
        message:
          'Take the value as an argument; apps/web/src/server/config.ts reads it.',
      },
    ],
  },
}

export default [...base, ...infrastructureBoundaries, noEnvironmentReads]
