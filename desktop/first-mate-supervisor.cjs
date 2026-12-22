'use strict'
// A crew role hosted on the Claude CLI: the shared supervisor in
// crew-supervisor.cjs with the connector in claude-connector.cjs. The host
// and its tests reach both through this one module, as before the split.
const crew = require('./crew-supervisor.cjs')
const claude = require('./claude-connector.cjs')

// options as crew-supervisor.cjs takes them, less the connector, plus login
// and profile (claude-connector.cjs).
function supervisor(options) {
  const s = crew.supervisor({ ...options, connector: claude.connector })
  const login = options.login === 'shared' ? 'shared' : 'profile'
  return Object.defineProperty(s, 'login', { get: () => login, enumerable: true })
}

// As before the split, the plan names the settings file it will write.
function preflight(o) {
  const plan = crew.preflight({ ...o, connector: claude.connector })
  plan.settingsFile = plan.files.find(f => f.name === claude.SETTINGS).file
  return plan
}

module.exports = { ARGV: claude.ARGV, INHERIT: crew.INHERIT, GRACE: crew.GRACE, BRIEFING: crew.BRIEFING, supervisor, preflight,
  hostSettings: claude.hostSettings, redact: crew.redact, Refused: crew.Refused }
