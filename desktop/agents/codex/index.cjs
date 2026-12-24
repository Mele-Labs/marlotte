'use strict'
// Codex, spoken to over `codex app-server`: JSON lines on its own input and output, so nothing listens.
// Written against 0.174.0 and the schema that version generates. Parts it uses are marked experimental there.
const { find, launch } = require('./launch.cjs')
const { connect } = require('./session.cjs')

const about = {
  id: 'codex', name: 'Codex', provider: 'OpenAI', harness: 'Codex', plan: 'ChatGPT plan',
  // Said where the person chooses it.
  without: 'In Marlotte, Codex doesn’t use a project’s own Codex model, hooks or command rules, even ones you approved.',
  // Which names it sets for the programs it starts hasn't been looked at.
  inside: [],
  signIn: 'codex login', install: 'https://learn.chatgpt.com/docs/cli',
}
// Starting it writes nothing.
const sweep = () => {}
module.exports = { about, find, launch, sweep, connect }
