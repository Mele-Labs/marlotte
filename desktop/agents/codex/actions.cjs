'use strict'
// What Codex did, as an action any agent can have done. `kind` says what the screen draws:
//   read {paths}  search {words}  run {command}  edit {files: [{path, change, to, diff}]}  web {query | url}
//   helper {asked}  plan {text}  todo {items}  ours {tool, input}  server {server, tool, input}  other {name}
// Each has `use`, its id, and once it has ended `output`, and `error` or `declined` where it was that.
const { createHash } = require('node:crypto')

// One id for one thing said, live or read back later, as the Engine keeps each once by its id.
const idOf = (thread, item) => createHash('sha256').update(`codex ${thread} ${item}`).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-4$3-a$4-$5')
const words = v => typeof v === 'string' ? v : v === undefined || v === null ? '' : JSON.stringify(v)
// The command as it was written, without the shell Codex runs it in. Anything harder to take apart is shown whole.
const bare = command => /^\/bin\/(?:zsh|bash|sh) -lc '([^']*)'$/.exec(command ?? '')?.[1] ?? command ?? ''

function command(item) {
  const parts = item.commandActions ?? [], all = type => parts.length > 0 && parts.every(p => type.includes(p.type)), run = bare(item.command)
  if (all(['read'])) return { kind: 'read', paths: parts.map(p => p.path), command: run }
  if (all(['search', 'listFiles'])) return { kind: 'search', words: parts.map(p => p.query ?? p.path ?? '').filter(Boolean).join(', '), command: run }
  return { kind: 'run', command: run }
}
const files = changes => (changes ?? []).map(({ path, kind, diff }) => ({ path, change: kind?.type ?? 'update', ...(kind?.move_path ? { to: kind.move_path } : {}), diff }))
const said = content => (content ?? []).map(c => c.text ?? `[${c.type === 'inputImage' || c.type === 'image' ? 'picture' : c.type}]`).join('\n')

const SHAPES = {
  commandExecution: i => ({ ...command(i), output: i.aggregatedOutput ?? '' }),
  fileChange: i => ({ kind: 'edit', files: files(i.changes) }),
  dynamicToolCall: i => ({ ...(i.namespace === 'marlotte' ? { kind: 'ours', tool: i.tool } : { kind: 'other', name: i.tool }), input: i.arguments, output: said(i.contentItems) }),
  mcpToolCall: i => ({ kind: 'server', server: i.server, tool: i.tool, input: i.arguments, output: i.error?.message ?? said(i.result?.content) }),
  webSearch: i => ({ kind: 'web', ...(i.action?.url ? { url: i.action.url } : { query: i.query || (i.action?.queries ?? []).join(', ') }) }),
  collabAgentToolCall: i => ({ kind: 'helper', asked: i.prompt ?? '', helpers: i.receiverThreadIds ?? [] }),
  plan: i => ({ kind: 'plan', text: i.text }),
  imageView: i => ({ kind: 'read', paths: [i.path] }),
  imageGeneration: i => ({ kind: 'other', name: 'Make a picture', output: i.savedPath ?? '' }),
}
// Nothing the person needs a line for: their own words, what was said, and its thinking.
const QUIET = ['userMessage', 'agentMessage', 'reasoning', 'hookPrompt', 'functionCallOutput', 'subAgentActivity', 'sleep', 'contextCompaction']

// Undefined for what isn't an action. One this build doesn't know is still said to have happened.
function action(item, ended) {
  if (QUIET.includes(item.type)) return
  const { output, ...shape } = Object.hasOwn(SHAPES, item.type) ? SHAPES[item.type](item) : { kind: 'other', name: item.type }
  return { use: item.id, ...shape, ...(ended ? { output: words(output), ...(item.status === 'declined' ? { declined: true } : item.status === 'failed' || item.success === false ? { error: true } : {}) } : {}) }
}

module.exports = { action, idOf, bare }
