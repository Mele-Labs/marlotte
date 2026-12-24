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

const GONE = 'Marlotte’s tools stopped. Try again.'
// What a tool may ask of the open window. No record passes this way; those go through the Engine.
let ops = {}
// `voyage` is what journal.cjs opened. Returns what stops it.
function serve(journal, voyage) {
  const mine = ops = {
    changed: () => voyage.refresh().then(() => ({})),
  }
  return () => { if (ops === mine) ops = {} }
}

// The tools for one session. `binding` is the token file of the role that session holds.
function session(journal, binding) {
  const asked = new Map()
  let thread, next = 0, closed
  function start() {
    const t = thread = new Worker(join(__dirname, 'tools-server.cjs'), { workerData: { cli: journal.cli, home: journal.home, binding }, env: {} })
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
      if (!closed && !thread) start()
      const reply = closed ? null : await new Promise(go => { asked.set(++next, go); thread.postMessage({ n: next, message }) })
      return reply === null ? { jsonrpc: '2.0', id: message?.id ?? null, error: { code: -32000, message: GONE } } : reply
    },
    // The session has ended. A change already begun is finished, and nothing more is taken.
    close() {
      return closed ??= !thread ? Promise.resolve() : new Promise(go => {
        const t = thread, late = setTimeout(() => void t.terminate(), 30_000).unref()
        t.once('exit', () => { clearTimeout(late); go() })
        t.postMessage({ close: true })
      })
    },
  }
}
module.exports = { session, serve }
