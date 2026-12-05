import expoConfig from 'eslint-config-expo/flat.js'
import { clientBoundaries } from '@lifedeck/config/eslint/boundaries'

export default [
  ...expoConfig,
  ...clientBoundaries,
  {
    ignores: ['dist/*', '.expo/*', 'expo-env.d.ts'],
  },
]
