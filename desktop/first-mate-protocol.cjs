'use strict'
// First mate's wire, as pure functions: Claude Code's stream-json in, a small
// view model out, and the three lines the host may write back. No spawn, no
// file, no network, no Electron, so the supervisor (PR 2) and its tests can
// share it. Nothing read here is passed on whole: every event is rebuilt from
// the few fields it needs, and anything this file does not know is
// `unsupported`. Input never makes it throw.
//
// Wire shapes are from the public Claude Code and Agent SDK stream-json docs as
// read before A0. Each field below is [unconfirmed until A0]; A0 checks them
// against the pinned binary and any mismatch becomes a fixture here.
//   Spawn (PR 2): `--permission-prompt-tool stdio` is the flag value that
//   routes can_use_tool over this stdio channel, with no listener
//   [unconfirmed until A0]
//   - whether the host must send an `initialize` control_request before the
//     first user message [unconfirmed until A0]
//   Out of claude (stdout, one JSON object per line):
//   - system init: type "system", subtype "init", session_id, model,
//     permissionMode (camelCase). Only "default" is accepted; every other
//     value, including "bypassPermissions" and the classifier mode "auto"
//     that approves without asking, refuses the session [unconfirmed until A0]
//   - whether init repeats for every turn of a stream-json input session
//     [unconfirmed until A0]
//   - partial text: type "stream_event", event.type "content_block_delta",
//     event.delta.type "text_delta", event.delta.text [unconfirmed until A0]
//   - assistant: type "assistant", message.content[] of { type "text", text }
//     and { type "tool_use", id, name, input } [unconfirmed until A0]
//   - permission: type "control_request", request_id,
//     request.subtype "can_use_tool", request.tool_name, request.input
//     [unconfirmed until A0]
//   - result: type "result", session_id, is_error, duration_ms
//     [unconfirmed until A0]
//   Into claude (stdin, one JSON object per line):
//   - user message: { type "user", message: { role "user", content: [{ type
//     "text", text }] } } [unconfirmed until A0]
//   - permission answer: { type "control_response", response: { subtype
//     "success", request_id, response: { behavior "allow" } or { behavior
//     "deny", message } } }. Allow is sent without updatedInput, so this host
//     never holds or echoes the tool's input; if A0 finds updatedInput
//     required, that is a design change, not a patch [unconfirmed until A0]
//   - interrupt: { type "control_request", request_id, request: { subtype
//     "interrupt" } } [unconfirmed until A0]
//   - whether allow requires updatedInput (see above) [unconfirmed until A0]
//   - whether the CLI cancels a pending can_use_tool request on interrupt, or
//     still expects its answer [unconfirmed until A0]

// A line past this is refused and the stream is not read further. An assistant
// message carrying a large Write is the biggest line expected.
const MAX_LINE = 4 * 1024 * 1024
const PREVIEW = 160
const ID = /^[\x21-\x7e]{1,128}$/
const NAME = /^[A-Za-z0-9_.:-]{1,128}$/
const MODE = /^[A-Za-z]{1,32}$/
const LABEL = /^[a-z_]{1,32}$/

const object = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const id = v => typeof v === 'string' && ID.test(v) ? v : undefined
const label = v => typeof v === 'string' && LABEL.test(v) ? v : undefined
const unsupported = (reason, type) => type === undefined ? { kind: 'unsupported', reason } : { kind: 'unsupported', reason, type }

// One line of a tool's input for a card: control characters become spaces,
// runs of space collapse, and it stops at PREVIEW characters.
function preview(input) {
  let s
  try { s = typeof input === 'string' ? input : JSON.stringify(input) } catch { s = undefined }
  if (typeof s !== 'string') return ''
  const chars = Array.from(s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/ {2,}/g, ' ').trim())
  return chars.length > PREVIEW ? chars.slice(0, PREVIEW - 1).join('') + '…' : chars.join('')
}

// Bytes in, whole lines out. A line may arrive split at any byte, including
// inside a UTF-8 character. Once a line passes `max` the splitter stops in the
// `oversized` state for good: it neither grows nor guesses where the next
// object starts.
function splitter(max = MAX_LINE) {
  let parts = [], size = 0, state = 'ok'
  return {
    get state() { return state },
    push(chunk) {
      const lines = []
      if (state !== 'ok') return { lines, state }
      let buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
      for (;;) {
        const end = buf.indexOf(10)
        const piece = end === -1 ? buf : buf.subarray(0, end)
        if (size + piece.length > max) {
          parts = []; size = 0; state = 'oversized'
          return { lines, state }
        }
        if (end === -1) {
          if (piece.length) { parts.push(piece); size += piece.length }
          return { lines, state }
        }
        const line = Buffer.concat([...parts, piece]).toString('utf8').replace(/\r$/, '')
        parts = []; size = 0
        if (line.trim()) lines.push(line)
        buf = buf.subarray(end + 1)
      }
    },
  }
}

function init(x) {
  const session = id(x.session_id)
  const model = typeof x.model === 'string' && x.model.length <= 128 ? preview(x.model) : undefined
  const mode = typeof x.permissionMode === 'string' && MODE.test(x.permissionMode) ? x.permissionMode : undefined
  if (!session || !model || !mode) return unsupported('init-shape', 'system')
  return { kind: 'init', session, model, mode }
}

function assistant(x) {
  if (!object(x.message) || !Array.isArray(x.message.content)) return unsupported('assistant-shape', 'assistant')
  const blocks = []
  let omitted = 0
  for (const b of x.message.content) {
    if (object(b) && b.type === 'text' && typeof b.text === 'string') blocks.push({ kind: 'text', text: b.text })
    else if (object(b) && b.type === 'tool_use' && typeof b.name === 'string' && NAME.test(b.name))
      blocks.push({ kind: 'tool', name: b.name, preview: preview(b.input) })
    else omitted += 1
  }
  return { kind: 'assistant', blocks, omitted }
}

function permission(x) {
  const r = x.request
  const request = id(x.request_id)
  if (!request || !object(r) || typeof r.tool_name !== 'string' || !NAME.test(r.tool_name))
    return unsupported('permission-shape', 'control_request')
  return { kind: 'permission', id: request, tool: r.tool_name, preview: preview(r.input) }
}

function result(x) {
  const session = id(x.session_id)
  const duration = x.duration_ms === undefined ? undefined
    : Number.isSafeInteger(x.duration_ms) && x.duration_ms >= 0 ? x.duration_ms : null
  if (!session || typeof x.is_error !== 'boolean' || duration === null) return unsupported('result-shape', 'result')
  return duration === undefined ? { kind: 'result', session, error: x.is_error }
    : { kind: 'result', session, error: x.is_error, duration }
}

// One line of stdout as the view model sees it. Stateless; `session()` adds
// the rules that need memory.
function project(line) {
  let x
  try { x = JSON.parse(line) } catch { return unsupported('malformed') }
  if (!object(x)) return unsupported('not-object')
  const type = label(x.type)
  if (x.type === 'system' && x.subtype === 'init') return init(x)
  if (x.type === 'stream_event') {
    const e = x.event
    if (object(e) && e.type === 'content_block_delta' && object(e.delta) &&
      e.delta.type === 'text_delta' && typeof e.delta.text === 'string')
      return { kind: 'delta', text: e.delta.text }
    return unsupported('stream-event', type)
  }
  if (x.type === 'assistant') return assistant(x)
  if (x.type === 'control_request' && object(x.request) && x.request.subtype === 'can_use_tool') return permission(x)
  if (x.type === 'result') return result(x)
  return unsupported('unknown', type)
}

const line = value => JSON.stringify(value) + '\n'
function need(ok, what) { if (!ok) throw TypeError(what) }

function encodeUser(text) {
  need(typeof text === 'string' && text.trim() !== '' && Buffer.byteLength(text) <= MAX_LINE / 2, 'message text')
  return line({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } })
}

// Allow once or deny. There is no "always" here by design.
function encodePermission(request, behavior) {
  need(id(request) !== undefined, 'request id')
  need(behavior === 'allow' || behavior === 'deny', 'behavior')
  const answer = behavior === 'allow' ? { behavior: 'allow' } : { behavior: 'deny', message: 'The owner denied this.' }
  return line({ type: 'control_response', response: { subtype: 'success', request_id: request, response: answer } })
}

function encodeInterrupt(request) {
  need(id(request) !== undefined, 'request id')
  return line({ type: 'control_request', request_id: request, request: { subtype: 'interrupt' } })
}

// One child's stream, with the rules that need memory:
// - init fails closed: a malformed init, a missing session id, or a mode that
//   is missing or anything but `default` (bypassPermissions and auto
//   included) refuses the session, since every permission must reach the
//   owner as a card;
// - text, an assistant message or a permission request before a valid init
//   refuses the session;
// - an oversized line refuses the session;
// - a refused session yields nothing more and answers nothing;
// - a permission id seen before (pending, answered or stale) refuses the
//   session: two cards under one id could get one answer meant for the other;
// - `expire()` makes every pending request stale, for an interrupt or the
//   child's exit; a stale request can no longer be answered;
// - an answer to an id never asked, already answered or stale is refused;
// - a result before init is flagged `beforeInit`.
function session(max = MAX_LINE) {
  const split = splitter(max)
  const pending = new Set(), answered = new Set(), stale = new Set()
  let started = false, refused, interrupts = 0
  const refuse = reason => { refused = reason; pending.clear(); return { kind: 'refused', reason } }
  function accept(e) {
    if (e.kind === 'unsupported' && e.reason === 'init-shape') return [refuse('init')]
    if (!started && ['delta', 'assistant', 'permission'].includes(e.kind)) return [refuse('before-init')]
    if (e.kind === 'init') {
      if (e.mode !== 'default') return [e, refuse(e.mode === 'bypassPermissions' ? 'bypass' : 'mode')]
      started = true
      return [e]
    }
    if (e.kind === 'permission') {
      if (pending.has(e.id) || answered.has(e.id) || stale.has(e.id)) return [{ ...refuse('duplicate-permission'), id: e.id }]
      pending.add(e.id)
      return [e]
    }
    if (e.kind === 'result' && !started) return [{ ...e, beforeInit: true }]
    return [e]
  }
  return {
    get refused() { return refused },
    get pending() { return [...pending] },
    push(chunk) {
      if (refused) return []
      const { lines, state } = split.push(chunk)
      const out = []
      for (const l of lines) {
        out.push(...accept(project(l)))
        if (refused) return out
      }
      if (state === 'oversized') out.push(refuse('oversized'))
      return out
    },
    answer(request, behavior) {
      if (refused) return { refused: 'session' }
      if (behavior !== 'allow' && behavior !== 'deny') return { refused: 'behavior' }
      if (answered.has(request)) return { refused: 'answered' }
      if (stale.has(request)) return { refused: 'stale' }
      if (!pending.has(request)) return { refused: 'unknown' }
      pending.delete(request)
      answered.add(request)
      return { line: encodePermission(request, behavior) }
    },
    send(text) {
      if (refused) return { refused: 'session' }
      try { return { line: encodeUser(text) } } catch { return { refused: 'message' } }
    },
    expire() {
      const ids = [...pending]
      for (const request of ids) stale.add(request)
      pending.clear()
      return ids
    },
    interrupt() {
      if (refused) return { refused: 'session' }
      interrupts += 1
      return { line: encodeInterrupt('marlotte-interrupt-' + interrupts) }
    },
  }
}

module.exports = { MAX_LINE, PREVIEW, splitter, project, preview, encodeUser, encodePermission, encodeInterrupt, session }
