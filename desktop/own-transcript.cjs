'use strict'
// Claude Code's own record of a session, read to show the work again after the app was closed. It is
// theirs: nothing here writes to it, and Marlotte keeps no copy.
const fs = require('node:fs')
const { dirname, join } = require('node:path')

const SESSION = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const MOST = 32 * 1024 * 1024 // of the newest rows

// The rows from byte `since` on, which is where a line begins, and where the last whole line ends.
function read(file, since = 0) {
  let fd
  try { fd = fs.openSync(file, 'r') } catch { return { rows: [], to: since } }
  try {
    const { size } = fs.fstatSync(fd), from = Math.max(size < since ? 0 : since, size - MOST), bytes = Buffer.alloc(size - from)
    fs.readSync(fd, bytes, 0, bytes.length, from)
    // The first line may be cut, and the last half written.
    return { rows: bytes.toString('utf8').split('\n').slice(from && from !== since ? 1 : 0).flatMap(line => { try { return [JSON.parse(line)] } catch { return [] } }), to: from + bytes.lastIndexOf(10) + 1 }
  } finally { fs.closeSync(fd) }
}
const rows = file => read(file).rows

// `config` is Claude Code's own folder. Its projects are named by a rule of its own, so the session is
// looked for by its id.
function find(config, session) {
  if (!SESSION.test(session)) return
  const projects = join(config, 'projects')
  try { return fs.readdirSync(projects).map(name => join(projects, name, session + '.jsonl')).find(f => fs.existsSync(f)) } catch { /* none yet */ }
}
function transcript(config, session) {
  const file = find(config, session)
  if (!file) return { rows: [], helper: () => [] }
  return { rows: rows(file).filter(r => !r.isSidechain),
    helper: id => /^[\w-]+$/.test(id) ? rows(join(dirname(file), session, 'subagents', `agent-${id}.jsonl`)) : [] }
}


// What a hook of the owner's made of a call before it ran: the record has the call as it was first made, and then this
// (Claude Code 2.1.351). One that refused the call made nothing of it. All that Marlotte knows of such hooks is read here.
function rewrite(row) {
  if (row.type !== 'attachment' || row.attachment?.type !== 'hook_success' || row.attachment.hookEvent !== 'PreToolUse') return
  let said
  try { said = JSON.parse(row.attachment.stdout) } catch { return /* something else */ }
  const own = said?.hookSpecificOutput, input = own?.updatedInput
  const holds = own?.hookEventName === 'PreToolUse' && own.permissionDecision !== 'deny' && said.decision !== 'block' && said.continue !== false
  if (holds && input && typeof input === 'object' && !Array.isArray(input)) return { use: row.attachment.toolUseID, input }
}
// Where a session's record ends now.
const end = (config, session) => { try { return fs.statSync(find(config, session)).size } catch { return 0 } }
// The same for what was recorded since the last look, which ended at byte `from`. A helper's calls are in a record of its
// own, which isn't read here: until the app opens again, those show as they were first made.
function rewritten(config, session, from = 0) {
  const file = find(config, session), made = new Map(), ended = new Set()
  if (!file) return { made, to: from }
  const { rows: all, to } = read(file, from)
  for (const row of all) {
    for (const b of Array.isArray(row.message?.content) ? row.message.content : []) if (b?.type === 'tool_result') ended.add(b.tool_use_id)
    const one = rewrite(row)
    // Said after its end, it changed nothing.
    if (one && !ended.has(one.use)) made.set(one.use, one.input)
  }
  return { made, to }
}

module.exports = { transcript, rewrite, rewritten, end }
