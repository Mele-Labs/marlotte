'use strict'
// What Claude Code did, as an action any agent can have done (agents/shape.cjs). `own` is its own name and input for
// it, which the screen still draws from until it goes by `kind`.
const { isAbsolute, resolve } = require('node:path')

const words = v => typeof v === 'string' ? v : ''
const STATES = { completed: 'done', in_progress: 'running' }
const lines = (mark, text) => words(text) && words(text).replace(/\n$/, '').split('\n').map(l => mark + l).join('\n')
const change = x => [lines('-', x.old_string), lines('+', x.new_string ?? x.new_source ?? x.content)].filter(Boolean).join('\n')
const all = v => Array.isArray(v) ? v : []

function shape(name, x, folder) {
  const at = file => folder && !isAbsolute(words(file)) ? resolve(folder, words(file)) : words(file), file = at(x.file_path ?? x.notebook_path)
  const [, server, tool] = /^mcp__(.+?)__(.+)$/.exec(name) ?? []
  if (server) return server === 'marlotte' ? { kind: 'ours', tool, input: x } : { kind: 'server', server, tool, input: x }
  const about = words(x.description) ? { about: x.description } : {}
  switch (name) {
    case 'Read': return { kind: 'read', paths: [file] }
    case 'Edit': case 'NotebookEdit': case 'MultiEdit': return { kind: 'edit', files: [{ path: file, change: 'update', diff: [x, ...all(x.edits)].map(e => change(e ?? {})).filter(Boolean).join('\n') }] }
    // Whether the file is there already isn't said until it is written.
    case 'Write': return { kind: 'edit', files: [{ path: file, change: 'add', diff: change(x) }] }
    case 'Bash': return { kind: 'run', command: words(x.command), ...about }
    case 'Grep': case 'Glob': return { kind: 'search', words: words(x.pattern) }
    case 'WebFetch': return { kind: 'web', url: words(x.url) }
    case 'WebSearch': return { kind: 'web', query: words(x.query) }
    case 'Task': case 'Agent': return { kind: 'helper', asked: words(x.prompt), ...about }
    case 'Skill': return { kind: 'skill', name: words(x.skill ?? x.command) }
    case 'TodoWrite': return { kind: 'todo', items: all(x.todos).map(t => ({ text: words(t?.content), state: STATES[t?.status] ?? 'waiting' })) }
    // One line of its list, which it never gives whole.
    case 'TaskCreate': case 'TaskUpdate': return { kind: 'todo' }
    case 'AskUserQuestion': return { kind: 'question' }
    case 'ExitPlanMode': return { kind: 'plan', text: words(x.plan) }
  }
  return { kind: 'other', name }
}
const action = ({ id, name, input }, folder) => ({ use: id, ...shape(name, input ?? {}, folder), own: { name, input } })

// The same one, ended. `more` is what Claude Code says beside the result.
function ended(a, { content, is_error }, more, declined) {
  const output = typeof content === 'string' ? content : (content ?? []).map(x => x.type === 'text' ? x.text : `[${x.type}]`).join('\n')
  const patch = Array.isArray(more?.structuredPatch) && more.structuredPatch.length
    ? more.structuredPatch.map(h => `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@\n${h.lines.join('\n')}`).join('\n') : undefined
  const files = a.kind === 'edit' && patch ? { files: a.files.map(f => ({ ...f, change: more.type === 'update' ? 'update' : f.change, diff: patch })) } : {}
  return { ...a, ...files, output, ...(declined ? { declined: true } : is_error ? { error: true } : {}), own: { ...a.own, more } }
}

// The same for a line of the conversation, which has its name and input whether it was just done or is read back from
// a record. `patch` is what the change came to, once that is known.
function seen({ name, input, patch }) {
  const { input: _, ...a } = shape(name, input ?? {})
  return a.kind === 'edit' && patch ? { ...a, files: a.files.map(f => ({ ...f, diff: patch })) } : a
}

module.exports = { action, ended, seen }
