'use strict'
// What Claude Code did, as an action any agent can have done (agents/shape.cjs). `own` is its own name and input for
// it, which the screen still draws from until it goes by `kind`.
const { isAbsolute, resolve } = require('node:path')

const words = v => typeof v === 'string' ? v : ''
const STATES = { completed: 'done', in_progress: 'running' }
const lines = (mark, text) => words(text).split('\n').map(l => mark + l).join('\n')
const change = x => [x.old_string === undefined ? '' : lines('-', x.old_string), lines('+', x.new_string ?? x.content ?? x.new_source)].filter(Boolean).join('\n')

function shape(name, x, folder) {
  const at = file => folder && !isAbsolute(words(file)) ? resolve(folder, words(file)) : words(file), file = at(x.file_path ?? x.notebook_path)
  const [, server, tool] = /^mcp__(.+?)__(.+)$/.exec(name) ?? []
  if (server) return server === 'marlotte' ? { kind: 'ours', tool, input: x } : { kind: 'server', server, tool, input: x }
  switch (name) {
    case 'Read': return { kind: 'read', paths: [file] }
    case 'Edit': case 'NotebookEdit': return { kind: 'edit', files: [{ path: file, change: 'update', diff: change(x) }] }
    case 'MultiEdit': return { kind: 'edit', files: [{ path: file, change: 'update', diff: (x.edits ?? []).map(change).join('\n') }] }
    // Whether the file is there already isn't said until it is written.
    case 'Write': return { kind: 'edit', files: [{ path: file, change: 'add', diff: change(x) }] }
    case 'Bash': return { kind: 'run', command: words(x.command) }
    case 'Grep': case 'Glob': return { kind: 'search', words: words(x.pattern) }
    case 'WebFetch': return { kind: 'web', url: words(x.url) }
    case 'WebSearch': return { kind: 'web', query: words(x.query) }
    case 'Task': case 'Agent': return { kind: 'helper', asked: words(x.prompt) }
    case 'Skill': return { kind: 'skill', name: words(x.skill ?? x.command) }
    case 'TodoWrite': return { kind: 'todo', items: (x.todos ?? []).map(t => ({ text: words(t.content), state: STATES[t.status] ?? 'waiting' })) }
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

module.exports = { action, ended }
