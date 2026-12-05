// Config files and e2e specs sit outside src and are not part of a layer.
const SOURCE = ['src/**/*.ts', 'src/**/*.tsx']
const TESTS = ['**/*.test.ts', '**/*.test.tsx', '**/testing/**']

const RELATIVE = {
  regex: '^\\.\\.?(/|$)',
  message:
    'Use @/ inside a package and the package name across packages, never a relative path.',
}

const TEST_FAKES = {
  regex: '^@lifedeck/application/testing$',
  message: 'Test fakes stay out of shipped code.',
}

const INFRASTRUCTURE = {
  regex: '^@lifedeck/infrastructure',
  message:
    'Adapters are reached through the composition root in src/server, not imported here.',
}

function restrict(patterns, scope = {}) {
  return {
    files: SOURCE,
    ...scope,
    rules: { 'no-restricted-imports': ['error', { patterns }] },
  }
}

// An allowlist: any specifier outside it is an error, so a new dependency in
// an inner layer has to be added here on purpose.
function only(allowed, message) {
  return { regex: `^(?!(${allowed.join('|')})$)`, message }
}

export const domainBoundaries = [
  restrict([
    RELATIVE,
    only(['@/.*', 'vitest'], 'The domain imports nothing but itself.'),
  ]),
]

export const applicationBoundaries = [
  restrict([
    RELATIVE,
    only(
      ['@/.*', '@lifedeck/domain', 'zod', 'vitest'],
      'Use cases depend on the domain and on ports, never on an adapter or a framework.',
    ),
  ]),
]

const UI_PACKAGES = {
  regex: '^@lifedeck/(client|ui)',
  message: 'Server adapters do not depend on client packages.',
}

export const infrastructureBoundaries = [
  restrict([RELATIVE, UI_PACKAGES]),
  restrict([RELATIVE, UI_PACKAGES, TEST_FAKES], { ignores: TESTS }),
]

export const clientBoundaries = [
  restrict([RELATIVE, INFRASTRUCTURE]),
  restrict([RELATIVE, INFRASTRUCTURE, TEST_FAKES], { ignores: TESTS }),
]

// Webhook routes verify a signature and parse a payload with pure functions
// from the adapter that owns the format; everything else goes through src/server.
const COMPOSITION = ['src/server/**', 'src/app/api/**/*webhooks/**']

export const webBoundaries = [
  restrict([RELATIVE, INFRASTRUCTURE]),
  restrict([RELATIVE, INFRASTRUCTURE, TEST_FAKES], { ignores: TESTS }),
  restrict([RELATIVE], { files: COMPOSITION }),
  restrict([RELATIVE, TEST_FAKES], { files: COMPOSITION, ignores: TESTS }),
]
