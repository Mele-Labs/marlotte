'use strict'
// Claude Code, spoken to over `claude -p` with JSON lines both ways, as 2.1.351 was seen to speak.
const { find, launch, sweep } = require('./launch.cjs')
const { connect } = require('./session.cjs')

const about = {
  id: 'claude', name: 'Claude Code', provider: 'Anthropic', harness: 'Claude Code', plan: 'Claude subscription',
  signIn: 'claude auth login', install: 'https://code.claude.com/docs/en/setup',
}
module.exports = { about, find, launch, sweep, connect }
