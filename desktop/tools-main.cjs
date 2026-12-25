'use strict'
// The app's half of Marlotte's tools (tools-server.cjs). A session reaches them over the pipe the app
// already has to Claude Code, as the Agent SDK's in-process servers do: an entry of type `sdk`, and
// `mcp_message` requests that the app answers (own-session.cjs). So nothing else is started, nothing
// listens, and no other program can ask.
//
// Each session has a thread of its own, made for the binding its role holds, so a session can't be
// answered as another and a slow tool holds up neither the window nor another session. The thread is
// given the binding's path and never its token.
const { join } = require('node:path')
const { Worker } = require('node:worker_threads')

const { reads } = require('./tools-server.cjs')
const LIMIT = 60_000 // for what was begun when the session ended
// The tool that would change something, if that is what a message asks for.
const changes = message => message?.method === 'tools/call' && !reads.includes(message.params?.name) ? String(message.params?.name) : undefined
// What a tool may ask of the open window. No record passes this way; those go through the Engine.
let ops = {}
// `voyage` is what journal.cjs opened, and `work` keeps what a role changed (own-session.cjs). Returns what stops it.
function serve(journal, voyage, work) {
  const mine = ops = {
    changed: () => voyage.refresh().then(() => ({})),
    // Which of these entries the owner pressed for in this app, and what was on show at each press.
    presses: ({ entries }) => {
      if (!voyage.sitting) throw Error('This copy of Marlotte keeps no presses.')
      return Object.fromEntries(entries.filter(voyage.sitting.pressed).map(x => [x.id, voyage.sitting.saw(x)]))
    },
    // Where this app starts nobody, nobody has a copy of its own.
    work: ({ role, commits, redo, named }) => work ? work(role, commits, redo, named) : {},
    ...(voyage.handover ? { untold: voyage.handover.untold, bring: voyage.handover.bring } : {}),
  }
  return () => { if (ops === mine) ops = {} }
}

// The tools for one session. `binding` is the token file of the role that session holds.
function session(journal, binding, { limit = LIMIT } = {}) {
  const asked = new Map()
  let thread, next = 0, closed
  function start() {
    const t = thread = new Worker(join(__dirname, 'tools-server.cjs'), { workerData: { cli: journal.cli, home: journal.home, binding, presses: journal.crew?.hostDir ?? journal.state }, env: {} })
    t.unref()
    t.on('message', async ({ n, reply, ask, request }) => {
      if (ask === undefined) { asked.get(n)?.(reply); asked.delete(n); return }
      let said
      try {
        if (!Object.hasOwn(ops, request.op)) throw Error('This copy of Marlotte can’t do that.')
        said = { ok: true, result: await ops[request.op](request) }
      } catch (error) { said = { ok: false, message: error.message } }
      t.postMessage({ said: ask, ...said })
    })
    t.on('error', error => console.error('Marlotte’s tools stopped:', error.message))
    t.once('exit', () => { if (thread === t) thread = undefined; for (const go of asked.values()) go(null); asked.clear() })
  }
  return {
    // For `claude --mcp-config`.
    mcpServers: { marlotte: { type: 'sdk', name: 'marlotte' } },
    // The answer to one message, or undefined to one that wants none.
    async answer(message) {
      const no = why => ({ jsonrpc: '2.0', id: message?.id ?? null, error: { code: -32000, message: why } })
      if (closed) return no('Marlotte’s tools stopped before this. Nothing was done.')
      if (!thread) start()
      const n = ++next, reply = new Promise(go => { asked.set(n, go) })
      try { thread.postMessage({ n, message }) } catch { asked.delete(n); return no('Marlotte couldn’t read this call. Nothing was read or changed.') }
      const said = await reply
      return said !== null ? said : no(changes(message) ? 'Marlotte’s tools stopped before they said what came of this, so it may be done, or partly. Look at what’s there before you do it again.'
        : 'Marlotte’s tools stopped. Try again.')
    },
    changes,
    // The session has ended. A change already begun is finished, and nothing more is taken.
    close() {
      return closed ??= !thread ? Promise.resolve() : new Promise(go => {
        const t = thread, late = setTimeout(() => void t.terminate(), limit)
        t.once('exit', () => { clearTimeout(late); go() })
        t.postMessage({ close: true })
      })
    },
  }
}
module.exports = { session, serve }
