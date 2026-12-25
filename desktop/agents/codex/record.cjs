'use strict'
// Codex's own record of a session, asked of Codex itself. Its files are never opened.
const { action, idOf } = require('./actions.cjs')

const PAGE = 50, MOST = 2000 // turns
const HOW = { completed: 'answered', interrupted: 'stopped', failed: 'failed', inProgress: 'working' }

// Newest first, as far back as `enough` says.
async function turns(call, threadId, enough = () => false) {
  const all = []
  let cursor
  do {
    const page = await call('thread/turns/list', { threadId, itemsView: 'full', sortDirection: 'desc', limit: PAGE, ...(cursor ? { cursor } : {}) })
    all.push(...page.data)
    cursor = page.nextCursor
  } while (cursor && all.length < MOST && !enough(all))
  return { all, whole: !cursor }
}
const mine = turn => turn.items.filter(i => i.type === 'userMessage' && i.clientId).map(i => i.clientId)

// What was said and done, oldest first, in the shapes a running session gives:
//   { how, at, rows: [{ kind: 'you', id } | { kind: 'said', id, text } | { kind: 'compacted' } | { kind: 'did', action }] }
async function record(call, threadId) {
  const at = ms => Number.isFinite(ms) ? { at: new Date(ms).toISOString() } : {}
  const row = i => i.type === 'userMessage' ? i.clientId ? { kind: 'you', id: i.clientId } : undefined
    : i.type === 'agentMessage' ? i.text.trim() ? { kind: 'said', id: idOf(threadId, i.id), text: i.text.trim() } : undefined
      : i.type === 'contextCompaction' ? { kind: 'compacted' } : (a => a && { kind: 'did', action: a })(action(i, true))
  return (await turns(call, threadId)).all.reverse().map(t => ({ how: HOW[t.status], ...at(t.startedAt * 1000),
    rows: t.items.flatMap(i => { const r = row(i); return r ? [{ ...r, ...at(i.startedAtMs) }] : [] }) }))
}
// What became of each of these messages: how the last turn that has it ended, `never` where none has it, or `unsure` where not
// all of it was read.
async function fates(call, threadId, ids) {
  const { all: found, whole } = await turns(call, threadId, all => ids.every(id => all.some(t => mine(t).includes(id))))
  return Object.fromEntries(ids.map(id => { const t = found.find(t => mine(t).includes(id)); return [id, t ? HOW[t.status] : whole ? 'never' : 'unsure'] }))
}

// The turn that has this message. Null when none has, and undefined when not all of it was read.
async function turnOf(call, threadId, id) {
  const { all, whole } = await turns(call, threadId, all => all.some(t => mine(t).includes(id)))
  return all.find(t => mine(t).includes(id)) ?? (whole ? null : undefined)
}

module.exports = { record, fates, turnOf }
