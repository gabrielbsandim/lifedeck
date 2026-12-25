const { existsSync, readdirSync } = require('node:fs')
const { join } = require('node:path')

const workspaces = ['apps', 'packages'].flatMap(group =>
  readdirSync(join(__dirname, group)).map(name => join(__dirname, group, name)),
)

// Sources instead of dist, so the check needs no build and sees a cycle that
// crosses packages.
const sources = workspaces
  .map(path => [path, join(path, 'src/index.ts')])
  .filter(([, entry]) => existsSync(entry))
  .map(([path, entry]) => [
    `${require(join(path, 'package.json')).name}$`,
    entry,
  ])

module.exports = {
  resolve: {
    alias: {
      ...Object.fromEntries(sources),
      '@lifedeck/application/testing$': join(
        __dirname,
        'packages/application/src/testing/index.ts',
      ),
    },
    // `@/` is a different folder in each workspace; every file resolves it
    // through the tsconfig of its own.
    tsconfig: {
      configFile: join(__dirname, 'tsconfig.base.json'),
      references: workspaces,
    },
  },
}
