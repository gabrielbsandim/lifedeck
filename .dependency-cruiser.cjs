const SHIPPED_CLIENTS = '^(apps/[^/]+/src|packages/(client|i18n|ui))/'
const TESTS = ['\\.(test|spec)\\.tsx?$', '/src/testing/']

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'domain-is-pure',
      comment: 'The domain imports nothing but itself.',
      severity: 'error',
      from: { path: '^packages/domain/src/' },
      to: { pathNot: '^packages/domain/src/|/node_modules/vitest/' },
    },
    {
      name: 'application-knows-only-domain-and-zod',
      comment:
        'Use cases depend on the domain and on ports, never on an adapter or a framework.',
      severity: 'error',
      from: { path: '^packages/application/src/' },
      to: {
        pathNot:
          '^packages/(application|domain)/src/|/node_modules/(zod|vitest)/',
      },
    },
    {
      name: 'infrastructure-not-into-clients',
      comment: 'Server adapters do not depend on client packages.',
      severity: 'error',
      from: { path: '^packages/infrastructure/' },
      to: { path: '^packages/(client|ui)/' },
    },
    {
      name: 'adapters-only-through-the-composition-root',
      comment:
        'Adapters are wired in apps/web/src/server. Webhook routes use their pure signature and payload functions.',
      severity: 'error',
      from: {
        path: SHIPPED_CLIENTS,
        pathNot: ['^apps/web/src/server/', '^apps/web/src/app/api/.*webhooks/'],
      },
      to: { path: '^packages/infrastructure/' },
    },
    {
      name: 'packages-not-into-apps',
      comment: 'Dependencies point inward: no package knows an app.',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'apps-stay-apart',
      comment: 'What both apps need lives in a package.',
      severity: 'error',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/', pathNot: '^apps/$1/' },
    },
    {
      name: 'test-fakes-stay-in-tests',
      comment: 'Test fakes stay out of shipped code.',
      severity: 'error',
      from: { path: '^(apps|packages)/[^/]+/src/', pathNot: TESTS },
      to: { path: '^packages/application/(src|dist)/testing' },
    },
    {
      name: 'client-receives-react',
      comment:
        'Metro would load a second copy of React, which breaks hooks. Each app passes its own; types are fine.',
      severity: 'error',
      from: { path: '^packages/client/src/', pathNot: TESTS },
      to: {
        path: '/node_modules/(react|react-dom|@tanstack/[^/]+)/',
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      // Known violations match on files alone, so without this rule a listed
      // type-only cycle could turn into a load-time one unnoticed.
      name: 'no-runtime-cycle',
      comment: 'These modules load each other: one of them sees undefined.',
      severity: 'error',
      from: {},
      to: {
        circular: true,
        viaOnly: { dependencyTypesNot: ['type-only'] },
      },
    },
    {
      name: 'no-circular',
      comment: 'Move what both modules need to a third one.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'every-import-resolves',
      comment:
        'An import that resolves to nothing would slip past every rule above.',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    // Not `exclude`: that would drop the edge to a dist file along with the file.
    doNotFollow: {
      path: [
        '(^|/)node_modules/',
        '^(apps|packages)/[^/]+/(\\.expo|\\.next|android|build|coverage|dist|ios|out|playwright-report|public|test-results|web-build)/',
        '/(expo|next)-env\\.d\\.ts$',
      ],
    },
    tsPreCompilationDeps: true,
    webpackConfig: { fileName: '.dependency-cruiser.resolve.cjs' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['types', 'import', 'require', 'node', 'default'],
    },
  },
}
