'use strict'
// First mate's wire, as pure functions: Claude Code's stream-json in, a small
// view model out, and the three lines the host may write back. No spawn, no
// file, no network, no Electron, so the supervisor (PR 2) and its tests can
// share it. Nothing read here is passed on whole: every event is rebuilt from
// the few fields it needs, and anything this file does not know is
// `unsupported`. Input never makes it throw.
//
// Wire shapes are from the public Claude Code and Agent SDK stream-json docs as
// read before A0. Fields marked [unconfirmed until A0] are as first read; the
// A0 block below records what the pinned binary showed, and where the two
// differ the A0 block wins.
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
//   - decline: { type "control_response", response: { subtype "error",
//     request_id, error } } answers a control_request this host does not
//     serve (a malformed can_use_tool, or a subtype such as hook_callback), so
//     the turn does not wait on it [unconfirmed until A0]
//   - whether allow requires updatedInput (see above) [unconfirmed until A0]
//   - whether the CLI cancels a pending can_use_tool request on interrupt, or
//     still expects its answer [unconfirmed until A0]
// A0 (claude 2.1.351, a0-qualification.md) settled these [seen]:
//   - init comes after the first user message and repeats at the start of
//     every turn with the same session_id. A repeat with another session id
//     refuses the session.
//   - result also has subtype ("success", "error_during_execution") and
//     terminal_reason. An interrupt ends the turn with error_during_execution
//     and terminal_reason "aborted_streaming"; after an interrupt this host
//     sent, that is outcome "interrupted", not "failed".
//   - an interrupt cancels a pending card with { type
//     "control_cancel_request", request_id }; the card goes stale, and a late
//     answer to it is refused here (the CLI would ignore it).
//   - the interrupt is acknowledged by a control_response { response: {
//     subtype "success", request_id, response: { still_queued } } }.
//   - the interrupted turn's partial assistant message carries aborted: true.
//   - tool outcomes come back as type "user" messages of tool_result blocks
//     ({ tool_use_id, content, is_error }), and an interrupt adds a user text
//     "[Request interrupted by user]".
//   - an `initialize` control_response carries the account's email and
//     organization. This host never sends initialize, and every
//     control_response is rebuilt from request_id and subtype alone, so
//     nothing else in one reaches the window or the Engine.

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
        const bytes = Buffer.concat([...parts, piece])
        if (!require('node:buffer').isUtf8(bytes)) {
          parts = []; size = 0; state = 'malformed'
          return { lines, state }
        }
        const line = bytes.toString('utf8').replace(/\r$/, '')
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
      blocks.push(id(b.id) ? { kind: 'tool', name: b.name, use: b.id, preview: preview(b.input) } : { kind: 'tool', name: b.name, preview: preview(b.input) })
    else omitted += 1
  }
  return x.aborted === true ? { kind: 'assistant', blocks, omitted, aborted: true } : { kind: 'assistant', blocks, omitted }
}

// A tool's outcome, or the CLI's own text such as "[Request interrupted by
// user]". The content is previewed, never passed on whole.
function user(x) {
  if (!object(x.message) || !Array.isArray(x.message.content)) return unsupported('user-shape', 'user')
  const blocks = []
  let omitted = 0
  for (const b of x.message.content) {
    if (object(b) && b.type === 'text' && typeof b.text === 'string') blocks.push({ kind: 'text', text: b.text })
    else if (object(b) && b.type === 'tool_result') {
      // error only when is_error is a boolean: absent or malformed says nothing.
      const r = { kind: 'tool-result', ...(typeof b.is_error === 'boolean' ? { error: b.is_error } : {}), preview: preview(b.content) }
      if (id(b.tool_use_id)) r.use = b.tool_use_id
      blocks.push(r)
    }
    else omitted += 1
  }
  return { kind: 'user', blocks, omitted }
}

// A control_request this host can't serve keeps its id, if the id is usable,
// so the session can decline it instead of leaving the turn waiting.
function control(reason, request) {
  const e = unsupported(reason, 'control_request')
  return request === undefined ? e : { ...e, id: request }
}

// What a card shows of a tool's input, exactly, for the tools the connector
// offers. Each field the tool may carry is named here with its kind; the card
// shows the fields in this order. Input the schema doesn't cover, a missing
// required field, a value of another kind or a subject past SUBJECT makes the
// request `unclear`: it shows what it can and can only be denied.
//   text: shown exactly (see shown()); reason: the role's own words about the
//   use, previewed and labelled as such; number, boolean: literal.
const SUBJECT = 4000
const TOOLS = {
  Bash: { need: ['command'], has: { command: 'text', description: 'reason', timeout: 'number', run_in_background: 'boolean' } },
  Read: { need: ['file_path'], has: { file_path: 'text', offset: 'number', limit: 'number', pages: 'text' } },
  Write: { need: ['file_path', 'content'], has: { file_path: 'text', content: 'text' } },
  Edit: { need: ['file_path', 'old_string', 'new_string'], has: { file_path: 'text', old_string: 'text', new_string: 'text', replace_all: 'boolean' } },
  NotebookEdit: { need: ['notebook_path', 'new_source'],
    has: { notebook_path: 'text', cell_id: 'text', cell_type: 'text', edit_mode: 'text', new_source: 'text' } },
  Glob: { need: ['pattern'], has: { pattern: 'text', path: 'text' } },
  Grep: { need: ['pattern'], has: { pattern: 'text', path: 'text', glob: 'text', type: 'text', output_mode: 'text',
    '-i': 'boolean', '-n': 'boolean', multiline: 'boolean', '-A': 'number', '-B': 'number', '-C': 'number',
    context: 'number', head_limit: 'number', offset: 'number' } },
  Skill: { need: ['skill'], has: { skill: 'text', args: 'text' } },
  Task: { need: ['description', 'prompt'], has: { description: 'text', prompt: 'text', subagent_type: 'text' } },
}

// A character that draws nothing, or could pass for another, is named by its
// code point; so are controls. A backslash doubles, so no escape can be forged.
// A line break shows as \n and still breaks the line; spaces that end the
// text show as \x20, since nothing after them shows where they stop.
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Zs}\p{Co}\p{Cn}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800]/u
// Drawn as something else, or over the letter before: marks that go on any
// letter, loose Hangul parts, letters styled as ASCII, and stand-ins for - / : . | !
const PASSES = /[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f\u1160-\u11ff\ud7b0-\ud7ff\u{1d400}-\u{1d7ff}\ufb00-\ufb06\u2160-\u217f\u0251\u0261\u01c0\u01c3\u2010-\u2012\u2024\u2043\u2044\u2212\u2215\u2223\u2236\ua789]/u
// Letters most fonts draw as a Latin one. They are ordinary in their own
// script, so they are named only in a word that has a Latin letter, or none
// that is plainly theirs. Common ones, not Unicode's whole confusables table.
const TWINS = [
  [/\p{Script=Cyrillic}/u, /[АВЕКМНОРСТУХЅІЈԌԚԜӀҮаеорсухѕіјһԁԛԝӏү]/u],
  [/\p{Script=Greek}/u, /[ΑΒΕΖΗΙΚΜΝΟΡΤΥΧϹͿονϲϳ]/u],
  [/\p{Script=Armenian}/u, /[ՕՍօոսց]/u],
]
const hex = (c, n) => c.toString(16).toUpperCase().padStart(n, '0')
const named = ch => '\\u{' + hex(ch.codePointAt(0), 4) + '}'
function twins(word) {
  const letters = Array.from(word), latin = /\p{Script=Latin}/u.test(word)
  const out = TWINS.filter(([script, twin]) => latin || !letters.some(ch => script.test(ch) && !twin.test(ch)))
  return letters.map(ch => out.some(([, twin]) => twin.test(ch)))
}
function shown(s) {
  let out = '', last = ''
  const twin = s.split(/([\p{L}\p{M}\p{N}_]+)/u).flatMap((part, i) => i % 2 ? twins(part) : Array.from(part, () => false))
  for (const [i, ch] of Array.from(s).entries()) {
    const c = ch.codePointAt(0)
    if (ch === '\\') out += '\\\\'
    else if (ch === '\n') out += '\\n\n'
    else if (ch === '\t') out += '\\t'
    else if (ch === '\r') out += '\\r'
    else if (c < 0x20 || (c >= 0x7f && c <= 0x9f)) out += '\\x' + hex(c, 2)
    // The last test: a character Unicode holds equal to another spelling, such
    // as e and a loose accent for é, names the part that would hide in it.
    else if (ch !== ' ' && (HIDDEN.test(ch) || PASSES.test(ch) || twin[i] || (last + ch).normalize('NFC') !== last.normalize('NFC') + ch)) out += named(ch)
    else out += ch
    last = ch
  }
  const tail = out.length - out.replace(/ +$/, '').length
  return tail ? out.slice(0, -tail) + '\\x20'.repeat(tail) : out
}

function subject(tool, input) {
  const schema = Object.hasOwn(TOOLS, tool) ? TOOLS[tool] : undefined
  if (!schema) return { fields: [], unclear: 'tool' }
  if (!object(input)) return { fields: [], unclear: 'missing' }
  const fields = []
  let unclear, left = SUBJECT, reason
  for (const k of Object.keys(input)) if (!Object.hasOwn(schema.has, k)) unclear ??= 'field'
  for (const k of schema.need) if (input[k] === undefined) unclear ??= 'missing'
  for (const [k, kind] of Object.entries(schema.has)) {
    const v = input[k]
    if (v === undefined) continue
    if (kind === 'reason') {
      if (typeof v !== 'string') unclear ??= 'type'
      else if (v.trim()) reason = preview(v)
      continue
    }
    if (kind === 'number' ? !(typeof v === 'number' && Number.isFinite(v)) : kind === 'boolean' ? typeof v !== 'boolean' : typeof v !== 'string') {
      unclear ??= 'type'
      continue
    }
    if (kind !== 'text') { fields.push({ name: k, text: String(v) }); continue }
    const chars = Array.from(v)
    const f = { name: k, text: shown(chars.slice(0, Math.max(left, 0)).join('')) }
    if (!chars.length) f.empty = true
    if (chars.length > left) { f.cut = true; unclear = 'long' }
    left -= chars.length
    fields.push(f)
  }
  return { fields, unclear, reason }
}

function permission(x) {
  const r = x.request
  const request = id(x.request_id)
  if (!request || !object(r) || typeof r.tool_name !== 'string' || !NAME.test(r.tool_name))
    return control('permission-shape', request)
  const e = { kind: 'permission', id: request, tool: r.tool_name }
  const use = id(r.tool_use_id)
  if (use) e.use = use
  const { fields, unclear, reason } = subject(r.tool_name, r.input)
  e.fields = fields
  if (reason) e.reason = reason
  // A request with no tool_use_id can't be matched to its outcome; it is
  // shown, and can be denied, but not allowed.
  if (unclear || !use) e.unclear = unclear ?? 'use'
  return e
}

// Usage as the result reports it: counts and the cost figure, numbers only,
// for the record (H7). Anything else in the object is left behind.
const COUNTS = ['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens']
function usage(x) {
  const out = {}
  const u = object(x.usage) ? x.usage : {}
  for (const k of COUNTS) if (Number.isSafeInteger(u[k]) && u[k] >= 0) out[k] = u[k]
  if (typeof x.total_cost_usd === 'number' && Number.isFinite(x.total_cost_usd) && x.total_cost_usd >= 0) out.cost_usd = x.total_cost_usd
  return Object.keys(out).length ? out : undefined
}

function result(x) {
  const session = id(x.session_id)
  const duration = x.duration_ms === undefined ? undefined
    : Number.isSafeInteger(x.duration_ms) && x.duration_ms >= 0 ? x.duration_ms : null
  if (!session || typeof x.is_error !== 'boolean' || duration === null) return unsupported('result-shape', 'result')
  const e = { kind: 'result', session, error: x.is_error, outcome: x.is_error ? 'failed' : 'done' }
  if (duration !== undefined) e.duration = duration
  const used = usage(x)
  if (used) e.usage = used
  // Only `session()` knows whether this host asked for the interrupt.
  if (x.is_error && x.subtype === 'error_during_execution' && x.terminal_reason === 'aborted_streaming') e.aborted = true
  return e
}

// One line of stdout as the view model sees it. Stateless; `session()` adds
// the rules that need memory.
// Like the private account parser, compare the number of JSON member
// separators with the members that survived parsing. Arrays are valid here,
// but their indexes are not JSON members. Escaped aliases count as duplicates.
// Walk iteratively to handle deeply nested rows.
function uniqueMembers(line, row) {
  let members = 0
  const left = [row]
  while (left.length) {
    const value = left.pop()
    if (!value || typeof value !== 'object') continue
    if (!Array.isArray(value)) members += Object.keys(value).length
    for (const item of Object.values(value)) left.push(item)
  }
  const separators = line.replace(/"(?:[^"\\]|\\.)*"/g, '').match(/:/g)
  return members === (separators?.length ?? 0)
}

function project(line) { return decode(line) }
function decode(line, finals, validateInit, sessionId) {
  let x
  try {
    x = JSON.parse(line)
    if (!uniqueMembers(line, x)) return unsupported('ambiguous')
  } catch { return unsupported('malformed') }
  if (!object(x)) return unsupported('not-object')
  if (sessionId !== undefined && (x.type === 'assistant' || x.type === 'stream_event') &&
      Object.hasOwn(x, 'session_id') && x.session_id !== sessionId) return unsupported('isolation')
  const type = label(x.type)
  if (x.type === 'system' && x.subtype === 'init') {
    if (validateInit && !validateInit(x)) return unsupported('isolation', 'system')
    return init(x)
  }
  // Any other system message that names a permission mode, such as a status
  // line after a mode change mid-session.
  if (x.type === 'system' && x.permissionMode !== undefined)
    return { kind: 'mode', mode: typeof x.permissionMode === 'string' && MODE.test(x.permissionMode) ? x.permissionMode : '?' }
  if (x.type === 'stream_event') {
    const e = x.event
    if (object(e) && e.type === 'content_block_delta' && object(e.delta) &&
      e.delta.type === 'text_delta' && typeof e.delta.text === 'string')
      return { kind: 'delta', text: e.delta.text }
    return unsupported('stream-event', type)
  }
  if (x.type === 'assistant') return assistant(x)
  if (x.type === 'control_request')
    return object(x.request) && x.request.subtype === 'can_use_tool' ? permission(x) : control('unknown', id(x.request_id))
  if (x.type === 'result') {
    const e = result(x)
    if (finals && e.kind === 'result' && !e.error && x.subtype === 'success' &&
        typeof x.result === 'string' && Buffer.byteLength(x.result) <= 4200) finals.set(e, x.result)
    return e
  }
  if (x.type === 'user') return user(x)
  if (x.type === 'control_cancel_request') {
    const request = id(x.request_id)
    return request ? { kind: 'cancel', id: request } : unsupported('cancel-shape', type)
  }
  // An ack keeps its id and whether it succeeded, nothing else: an
  // `initialize` reply's account, email and organization stop here.
  if (x.type === 'control_response') {
    const r = x.response, request = object(r) ? id(r.request_id) : undefined
    if (!request || (r.subtype !== 'success' && r.subtype !== 'error')) return unsupported('ack-shape', type)
    return { kind: 'ack', id: request, ok: r.subtype === 'success' }
  }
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

// The error answer to a control_request this host does not serve. The message
// is fixed: nothing from the request is echoed.
function encodeDecline(request) {
  need(id(request) !== undefined, 'request id')
  return line({ type: 'control_response', response: { subtype: 'error', request_id: request, error: 'Marlotte does not serve this request.' } })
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
// - text, an assistant message or any control_request before a valid init
//   refuses the session;
// - after init, a control_request this host can't serve (a malformed
//   can_use_tool, an unknown subtype) becomes `declined`, which the host
//   answers with `encodeDecline` so the turn does not hang; one with no usable
//   id can't be answered, so it refuses the session;
// - an oversized line refuses the session;
// - a refused session yields nothing more and answers nothing;
// - a permission id seen before (pending, answered or stale) refuses the
//   session: two cards under one id could get one answer meant for the other;
// - `expire()` makes every pending request stale, for an interrupt or the
//   child's exit; a stale request can no longer be answered;
// - an answer to an id never asked, already answered or stale is refused;
// - allow is refused for a request whose subject is `unclear`; deny stands;
// - a result before init is flagged `beforeInit`;
// - init repeats every turn; a repeat under another session id refuses the
//   session; so does any other system message naming a mode but `default`;
// - started to resume `expect`, a first init under another id refuses the
//   session (`resume-changed`): it is not the conversation asked for;
// - a result the CLI aborted after an interrupt this session sent has outcome
//   `interrupted`; aborted with no interrupt asked, it stays `failed`;
// - `control_cancel_request` makes that pending card stale, as `stale`; a
//   cancel for an id no longer pending yields nothing;
// - a `control_response` is passed on only as the ack of an interrupt this
//   session sent (`interrupted`); any other is unsupported, its body unread.
function session(max = MAX_LINE, expect, validateInit) {
  const split = splitter(max)
  // The private terminal body never becomes an event or a transcript field.
  const finals = new WeakMap()
  let waitingForInit = false, activeTurn = false
  // An isolated turn can use only the tools its own checked init declared.
  // A repeated init must not change that set under an outstanding card.
  let declared
  const checkInit = validateInit && (row => {
    if (!validateInit(row) || !Array.isArray(row.tools)) return false
    const next = new Set(row.tools)
    if (declared && (next.size !== declared.size || row.tools.some(name => !declared.has(name)))) return false
    declared = next
    return true
  })
  const pending = new Set(), answered = new Set(), stale = new Set(), asked = new Set(), unclear = new Set()
  let started, refused, interrupts = 0, interrupting = false
  const refuse = reason => { refused = reason; pending.clear(); return { kind: 'refused', reason } }
  function accept(e) {
    if (e.kind === 'unsupported' && e.reason === 'ambiguous') return [refuse('ambiguous')]
    if (e.kind === 'unsupported' && e.reason === 'isolation') return [refuse('isolation')]
    if (e.kind === 'unsupported' && e.reason === 'init-shape') return [refuse('init')]
    const asks = e.kind === 'permission' || e.type === 'control_request'
    if (validateInit && !activeTurn && (asks || ['init', 'delta', 'assistant', 'user'].includes(e.kind)))
      return [refuse('outside-turn')]
    if (waitingForInit && (e.kind === 'result' || e.type === 'result')) return [refuse('before-init')]
    if (validateInit && !activeTurn && e.kind === 'result' && interrupting && e.session === started) {
      interrupting = false
      return []
    }
    if (validateInit && ((e.kind === 'unsupported' && e.type === 'result') ||
        (e.kind === 'result' && (!activeTurn || e.session !== started)))) return [refuse('terminal')]
    if ((!started || waitingForInit) && (asks || ['delta', 'assistant', 'user'].includes(e.kind))) return [refuse('before-init')]
    if (validateInit && ((e.kind === 'permission' && !declared?.has(e.tool)) ||
        (e.kind === 'assistant' && e.blocks.some(b => b.kind === 'tool' && !declared?.has(b.name)))))
      return [refuse('isolation')]
    if (asks && e.id === undefined) return [refuse('control-request')]
    if (asks && (pending.has(e.id) || answered.has(e.id) || stale.has(e.id))) return [{ ...refuse('duplicate-permission'), id: e.id }]
    if (e.kind === 'init') {
      if (e.mode !== 'default') return [e, refuse(e.mode === 'bypassPermissions' ? 'bypass' : 'mode')]
      if (started && started !== e.session) return [refuse('init-changed')]
      if (!started && expect !== undefined && e.session !== expect) return [e, refuse('resume-changed')]
      waitingForInit = false
      const repeat = started !== undefined
      started = e.session
      return repeat ? [{ ...e, repeat }] : [e]
    }
    if (e.kind === 'mode') return e.mode === 'default' ? [] : [refuse(e.mode === 'bypassPermissions' ? 'bypass' : 'mode')]
    if (e.kind === 'cancel') {
      if (!pending.has(e.id)) return []
      pending.delete(e.id)
      stale.add(e.id)
      return [{ kind: 'stale', ids: [e.id] }]
    }
    if (e.kind === 'ack') {
      if (!asked.has(e.id)) return [unsupported('ack-unknown', 'control_response')]
      asked.delete(e.id)
      return [{ kind: 'interrupted', id: e.id, ok: e.ok }]
    }
    if (e.kind === 'result') {
      activeTurn = false
      const { aborted, ...r } = e
      if (started && started === r.session && !interrupting && !pending.size && finals.has(e))
        finals.set(r, finals.get(e))
      if (aborted && interrupting) r.outcome = 'interrupted'
      interrupting = false
      if (!started) r.beforeInit = true
      return [r]
    }
    if (e.kind === 'permission') {
      pending.add(e.id)
      if (e.unclear) unclear.add(e.id)
      return [e]
    }
    if (asks) {
      answered.add(e.id)
      return [{ kind: 'declined', id: e.id, reason: e.reason }]
    }
    return [e]
  }
  return {
    takeFinal(event) {
      const value = finals.get(event)
      finals.delete(event)
      return value
    },
    get refused() { return refused },
    get pending() { return [...pending] },
    push(chunk) {
      if (refused) return []
      const { lines, state } = split.push(chunk)
      const out = []
      for (const l of lines) {
        out.push(...accept(decode(l, finals, checkInit, started)))
        if (refused) return out
      }
      if (state !== 'ok') out.push(refuse(state))
      return out
    },
    answer(request, behavior) {
      if (refused) return { refused: 'session' }
      if (behavior !== 'allow' && behavior !== 'deny') return { refused: 'behavior' }
      if (answered.has(request)) return { refused: 'answered' }
      if (stale.has(request)) return { refused: 'stale' }
      if (!pending.has(request)) return { refused: 'unknown' }
      // What the owner couldn't see exactly, they can't allow.
      if (behavior === 'allow' && unclear.has(request)) return { refused: 'unclear' }
      pending.delete(request)
      answered.add(request)
      return { line: encodePermission(request, behavior) }
    },
    send(text) {
      if (refused) return { refused: 'session' }
      try {
        const line = encodeUser(text)
        activeTurn = true
        declared = undefined
        waitingForInit = !!validateInit
        return { line }
      } catch { return { refused: 'message' } }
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
      const request = 'marlotte-interrupt-' + interrupts
      asked.add(request)
      interrupting = true
      return { line: encodeInterrupt(request) }
    },
  }
}

module.exports = { MAX_LINE, PREVIEW, SUBJECT, TOOLS, shown, splitter, uniqueMembers, project, preview, encodeUser, encodePermission, encodeDecline, encodeInterrupt, session }
