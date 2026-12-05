import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
import { webBoundaries } from '@lifedeck/config/eslint/boundaries'

const config = [
  {
    ignores: ['.next/**', 'coverage/**', 'node_modules/**', 'public/**'],
  },
  ...nextVitals,
  ...nextTs,
  ...webBoundaries,
]

export default config
