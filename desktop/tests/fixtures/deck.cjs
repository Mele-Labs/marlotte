'use strict'
// A Voyage's entries, an Engine that gives them, and a session's file, for the checks of Below Deck.
const fs = require('node:fs')
const { join } = require('node:path')
const id = n => 've_01JABCDEFGHJKMNPQRSTVWXY' + n + '0'
const at = n => new Date(Date.UTC(2026, 11, 23, 14, n)).toISOString()
const entry = (n, kind, caller, body, more = {}) => ({ id: id(n), seq: 40 + n, voyage: 'build', kind, body, level: 'recorded', trust: 'asserted', caller, occurred_at: at(n), recorded_at: at(n), key: 'k' + n, ...more })
const steps = [{ id: 'wake', title: 'Resume after restart', role: 'engineer', status: 'held' }, { id: 'review', title: 'Independent review', role: 'first-mate', needs: ['wake'], status: 'waiting' }]
const entries = [
  entry(1, 'voyage', 'agent:first-mate', { title: 'Deliver messages', status: 'open', goal: 'No message is lost over a restart' }),
  entry(2, 'plan', 'agent:first-mate', { revision: 1, steps: steps.slice(0, 1) }),
  entry(3, 'plan', 'agent:first-mate', { revision: 2, steps }, { supersedes: id(2) }),
  entry(4, 'assignment', 'agent:first-mate', { step: 'wake', holder: { role: 'engineer' }, branch: 'fix/wake' }),
  entry(5, 'handback', 'agent:engineer', { assignment: id(4), outcome: 'Messages are read again after a restart', commits: ['4f1c2d9'] }, { refs: [{ kind: 'commit', id: '4f1c2d9' }] }),
  entry(6, 'verification', 'agent:inspector', { assignment: id(4), candidate: '4f1c2d9', command: 'cargo test -p marlotte-engine restart', exit_code: 1, run_by: 'inspector', independent: true }),
  entry(7, 'return', 'agent:first-mate', { assignment: id(4), handback: id(5), reason: 'The restart test fails when two messages wait' }),
]
const status = { version: '0.4.0', home: '/example/engine', pid: 4242, uptime_ms: 5_400_000, reports: {}, attachment_bytes: 40960, database_bytes: 1_572_864, cursor: 47, schema: 9, fleetd_sha256: 'ab'.repeat(32) }
const SESSION = '0b7e2f64-3a51-4c8d-9e20-5d1f7a6c8b90'
const line = (n, x) => JSON.stringify({ parentUuid: null, isSidechain: false, uuid: 'u' + n, timestamp: new Date(Date.UTC(2026, 11, 23, 15, 0, n)).toISOString(), cwd: '/example/marlotte', gitBranch: 'main', version: '2.4.1', sessionId: SESSION, ...x }) + '\n'
const uses = (n, use, name, input) => line(n, { type: 'assistant', message: { model: 'claude-opus-5-6', role: 'assistant', content: [{ type: 'tool_use', id: use, name, input }] } })
const gives = (n, use, content, more = {}) => line(n, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: use, content, ...(more.failed ? { is_error: true } : {}) }] }, ...(more.patch ? { toolUseResult: { structuredPatch: [{ lines: more.patch }] } } : {}) })
const says = (n, text) => line(n, { type: 'assistant', message: { model: 'claude-opus-5-6', role: 'assistant', content: [{ type: 'text', text }] } })
const talk = [
  line(1, { type: 'user', permissionMode: 'acceptEdits', message: { role: 'user', content: 'Why does the restart test fail?' } }),
  line(2, { type: 'file-history-snapshot' }),
  says(3, 'I’ll run it and read where it stops.'),
  uses(4, 't1', 'Bash', { command: 'cargo test -p marlotte-engine restart', description: 'Run the restart tests' }),
  gives(9, 't1', 'test restart::two_waiting ... FAILED\nassertion failed: left 1, right 2', { failed: true }),
  uses(10, 't2', 'Read', { file_path: '/example/marlotte/crates/marlotte-engine/src/inbox.rs' }),
  gives(10, 't2', '1  pub struct Inbox'),
  uses(12, 't3', 'Edit', { file_path: '/example/marlotte/crates/marlotte-engine/src/inbox.rs', old_string: 'first()', new_string: 'iter()' }),
  gives(12, 't3', 'The file has been updated.', { patch: [' fn wake', '-  self.waiting.first()', '+  self.waiting', '+    .iter()'] }),
  says(14, 'It read only the first waiting message. It reads all of them now, and I’m running the test again.'),
]
// Writes the session where Claude Code would, and names it where the app does.
function session(root, role = 'first-mate') {
  const hostDir = join(root, 'crew'), folder = join(root, '.claude/projects/-example-marlotte'), file = join(folder, SESSION + '.jsonl')
  fs.mkdirSync(hostDir, { recursive: true }); fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(join(hostDir, role + '.session.json'), JSON.stringify({ session: SESSION }))
  fs.writeFileSync(file, talk.join(''))
  return { hostDir, homes: [root], file }
}
const engine = { entries: async voyage => ({ state: 'ok', entries: voyage === 'build' ? entries : [], partial: false }), status: async () => ({ state: 'ok', status }) }
module.exports = { entries, engine, session, uses, gives, says, line, id, SESSION }
