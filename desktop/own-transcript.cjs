'use strict'
// Claude Code's own record of a session, read to show the work again after the app was closed. It is
// theirs: nothing here writes to it, and Marlotte keeps no copy.
const fs = require('node:fs')
const { join } = require('node:path')

const SESSION = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const MOST = 32 * 1024 * 1024 // of the newest rows

function rows(file) {
  let fd
  try { fd = fs.openSync(file, 'r') } catch { return [] }
  try {
    const { size } = fs.fstatSync(fd), from = Math.max(0, size - MOST), bytes = Buffer.alloc(size - from)
    fs.readSync(fd, bytes, 0, bytes.length, from)
    // The first line may be cut, and the last half written.
    return bytes.toString('utf8').split('\n').slice(from ? 1 : 0).flatMap(line => { try { return [JSON.parse(line)] } catch { return [] } })
  } finally { fs.closeSync(fd) }
}

// `config` is Claude Code's own folder. Its projects are named by a rule of its own, so the session is
// looked for by its id.
function transcript(config, session) {
  const none = { rows: [], helper: () => [] }
  if (!SESSION.test(session)) return none
  const projects = join(config, 'projects')
  let dir
  try { dir = fs.readdirSync(projects).map(name => join(projects, name)).find(d => fs.existsSync(join(d, session + '.jsonl'))) } catch { /* none yet */ }
  if (!dir) return none
  return { rows: rows(join(dir, session + '.jsonl')).filter(r => !r.isSidechain),
    helper: id => /^[\w-]+$/.test(id) ? rows(join(dir, session, 'subagents', `agent-${id}.jsonl`)) : [] }
}

module.exports = { transcript }
