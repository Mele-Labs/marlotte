'use strict'

// Offline capability report, never an authorization input. No profile discovery,
// process creation or renderer-supplied evidence. Report the first missing
// identity guarantee alongside the shared execution barrier.
const reasons = Object.freeze({
  claude: 'Claude account checks are unverified. Supervised work is disabled.',
  codex: 'Codex workspace identity is unverified. Supervised work is disabled.',
})

function readiness() {
  return Object.freeze(Object.entries(reasons).map(([provider, reason]) =>
    Object.freeze({ provider, ready: false, reason })))
}

module.exports = { readiness }
