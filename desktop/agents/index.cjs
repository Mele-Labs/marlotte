'use strict'
// The agents a crew member can run on (docs/design/any-agent/README.md). Each has a folder of its own, and everything
// that belongs to one provider stays in it: its program, protocol, tool names, folders and sign-in. What starts a
// session and records what is said goes by what is here, and by nothing else.
//
// An agent is:
//   about              its name, its maker and harness as the Engine records them, what it runs on, how to install it and sign in,
//                      and in `inside` the names it sets for programs it starts, which a new session must not have
//   find(env, home)    where its program is, or undefined
//   launch(options)    how it is started, with what bills apart left out and named
//   sweep(dir)         takes away what a start left in Marlotte's folder when the app was killed
//   connect(options)   one conversation over the program's input and output
// The first also has, for the conversations that aren't read through `connect` yet (own-session.cjs):
//   seen(line)         what one line says was done, as an action any agent can have done
//   turnsIn()          where each turn ends in its own record
// shape.cjs says what launch and connect take, give and tell, and tests/agents.cjs holds every agent here to it.
const agents = { claude: require('./claude/index.cjs'), codex: require('./codex/index.cjs') }
// Who a crew member works on.
const [first] = Object.values(agents)

module.exports = { agents, first }
