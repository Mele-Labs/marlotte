'use strict'
// The app's half of Marlotte's tools (tools-server.cjs): the entry a session loads them from, and
// what a tool may ask of the open window: to show a change at once, and to keep the files a result is about. No record passes this way; those
// go through the Engine. A request is a file in a private folder and so is its answer, so there is no listener.
const fs = require('node:fs')
const { join } = require('node:path')
const { writeJson } = require('./private-files.cjs')

const NAME = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const folderOf = journal => join(journal.crew.hostDir, 'tools')

// For `claude --mcp-config`. `binding` is the token file of the role the session holds: its path, never its token.
const config = (journal, binding) => ({ mcpServers: { marlotte: { type: 'stdio', command: process.execPath, args: [join(__dirname, 'tools-server.cjs')],
  env: { ELECTRON_RUN_AS_NODE: '1', MARLOTTE_TOOLS_CLI: journal.cli, MARLOTTE_FLEET_HOME: journal.home, MARLOTTE_BINDING_FILE: binding, MARLOTTE_TOOLS_FOLDER: folderOf(journal) } } } })

// What an ordinary file holds. A pipe would never end, so it is opened without waiting and read only if it is a file.
function text(path) {
  const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK | fs.constants.O_NOFOLLOW)
  try {
    if (!fs.fstatSync(fd).isFile()) throw Error('Not a file')
    return fs.readFileSync(fd, 'utf8')
  } finally { fs.closeSync(fd) }
}

// `voyage` is what journal.cjs opened, and `work` keeps what a role changed (own-session.cjs). Returns what stops it.
function serve(journal, voyage, work) {
  const folder = folderOf(journal)
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
  const st = fs.lstatSync(folder)
  if (!st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o077)) throw Error('Unsafe tools folder')
  // Whoever left these has stopped waiting.
  for (const name of fs.readdirSync(folder)) fs.rmSync(join(folder, name), { force: true })
  const ops = {
    changed: () => voyage.refresh().then(() => ({})),
    // Which of these entries the owner pressed for in this app, and what was on show at each press.
    presses: ({ entries }) => {
      if (!voyage.sitting) throw Error('This copy of Marlotte keeps no presses.')
      return Object.fromEntries(entries.filter(voyage.sitting.pressed).map(x => [x.id, voyage.sitting.saw(x)]))
    },
    ...(work ? { work: ({ role }) => work(role) } : {}),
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
        const request = JSON.parse(text(join(folder, name)))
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
