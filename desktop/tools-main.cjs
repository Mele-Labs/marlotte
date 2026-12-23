'use strict'
// The app's half of Marlotte's tools (tools-server.cjs): the entry a session loads them from, and
// the answers only the open app has. A request is a file in a private folder and so is its answer:
// no listener, and nothing outside this Mac user's own files. Nothing here writes to the Engine.
const fs = require('node:fs')
const { join } = require('node:path')
const { writeJson } = require('./private-files.cjs')

const NAME = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const folderOf = journal => join(journal.crew.hostDir, 'tools')

// For `claude --mcp-config`. `binding` is the token file of the role the session holds: its path, never its token.
const config = (journal, binding) => ({ mcpServers: { marlotte: { type: 'stdio', command: process.execPath, args: [join(__dirname, 'tools-server.cjs')],
  env: { ELECTRON_RUN_AS_NODE: '1', MARLOTTE_TOOLS_CLI: journal.cli, MARLOTTE_FLEET_HOME: journal.home, MARLOTTE_BINDING_FILE: binding, MARLOTTE_TOOLS_FOLDER: folderOf(journal) } } } })

// `voyage` is what journal.cjs opened. Returns what stops it.
function serve(journal, voyage) {
  const folder = folderOf(journal)
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
  const st = fs.lstatSync(folder)
  if (!st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o077)) throw Error('Unsafe tools folder')
  // Whoever left these has stopped waiting.
  for (const name of fs.readdirSync(folder)) fs.rmSync(join(folder, name), { force: true })
  const ops = {
    changed: () => voyage.refresh().then(() => ({})),
    'quiz.ask'({ voyage: slug, questions }) {
      // The same questions asked again are the same quiz, so a retry never shows two.
      const quiz = voyage.quiz.offer(slug, { questions }, 'tool')
      if (!quiz) throw Error('This quiz can’t be shown. Keep a question to 300 bytes and a choice to 160, with no two choices the same.')
      return { quiz }
    },
    'quiz.answers'({ voyage: slug }) {
      const said = voyage.quiz.answers(slug)
      if (!said) throw Error('There is no quiz on this Voyage. Use quiz_ask first.')
      return said
    },
  }
  const taken = new Set()
  async function look() {
    let names = []
    try { names = fs.readdirSync(folder) } catch { return }
    for (const name of names) {
      const id = name.slice(0, -4)
      if (!name.endsWith('.ask') || !NAME.test(id) || taken.has(id)) continue
      taken.add(id)
      let said
      try {
        const request = JSON.parse(fs.readFileSync(join(folder, name), 'utf8'))
        if (!Object.hasOwn(ops, request.op)) throw Error('This copy of Marlotte can’t do that.')
        said = { ok: true, result: await ops[request.op](request) }
      } catch (error) { said = { ok: false, message: error.message } }
      try {
        // One nobody waits for any more has taken its question away.
        if (fs.existsSync(join(folder, name))) writeJson(join(folder, id + '.said'), said)
      } catch { /* the tool says that the app didn't answer */ }
    }
  }
  const watch = fs.watch(folder, () => void look())
  // A change the system didn't tell of is found soon after.
  const timer = setInterval(() => void look(), 1000)
  void look()
  return () => { watch.close(); clearInterval(timer) }
}
module.exports = { config, serve }
