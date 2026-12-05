module.exports = {
  extends: ['@commitlint/config-conventional'],
  // Dependabot writes release notes into the body, with lines no rule here
  // was meant for. Its subject is still conventional.
  ignores: [message => /^Signed-off-by: dependabot\[bot\]/m.test(message)],
}
