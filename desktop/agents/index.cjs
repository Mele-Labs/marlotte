'use strict'
// The agents a crew member can run on (docs/design/any-agent/README.md). Each has a folder of its own, and everything
// that belongs to one provider stays in it: its program, protocol, tool names, folders and sign-in. What starts a
// session and records what is said goes by what is here, and by nothing else.
//
// An agent is:
//   about              its name, its maker and harness as the Engine records them, what it runs on, how to install it and sign in
//   find(env, home)    where its program is, or undefined
//   launch(options)    { args, env, ignored }: how it is started. `ignored` names what was left out as it bills apart
//   connect(options)   one conversation over the program's input and output: open, send, stop, answer, choose, record,
//                      fates, limits, line and ended (codex/session.cjs says what each gives back)
const agents = { codex: require('./codex/index.cjs') }

module.exports = { agents }
