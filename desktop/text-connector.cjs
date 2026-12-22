'use strict'
// A text-only Claude connector for crew-supervisor.cjs, disabled: one message
// in, one plain-text answer out, no tools. Only the stream rules are here.
// There is no command line, and checkOptions() and plan() always refuse
// `disabled`, so the supervisor stops before it reads a folder or takes a
// lock. Nothing requires this file but its tests, and package.mjs leaves it
// out.
//
// session({ isolatedWorktree }) is the supervisor's session contract, with two
// more methods:
//   end({ code, signal }) -> [event]  the child has exited and its stdout has
//                                     closed. Call it after the last push()
//   takeFinal(result) -> text         the answer, once, and only after a clean
//                                     end. Before that it is undefined
//
// The one accepted stream is init, one assistant message of one text block,
// one successful result repeating that text, then exit 0. A result that
// reports failure is passed on and has no answer. Anything else is `refused`,
// and a refused session yields nothing more. Reasons:
//   outside-turn   any byte before the message was sent, even part of a line
//   before-init    an answer or result before init
//   isolation      init names another folder, any tool, MCP server or plugin,
//                  or an API key source other than none
//   init, mode     init is malformed or repeated, or a row names a permission
//                  mode other than default, at any depth
//   control        a control request, answer or cancel. None is ever answered
//   tool           a tool use or a tool's outcome
//   content        an assistant message that is not exactly one usable text
//                  block of this session, a second one, or one whose own
//                  metadata says it is not whole (SETTLED)
//   terminal       the result is malformed, is for another session, does not
//                  match the answer, or reports success beside metadata that
//                  says otherwise (SETTLED)
//   after-result   any row after the result
//   malformed, unexpected   a line that is not a JSON object, or any other row
//   oversized      more than MAX_OUTPUT bytes in all
//   incomplete, exit   it ended before a result or inside a line, or the exit
//                  was not a plain 0
// The assistant text is never an event, so unproven words reach no window.
//
// Before this can be wired (none of it is done here):
//   - Lifecycle, in the shared supervisor. It asks takeFinal() when the result
//     arrives, while the child is still running, so this connector would give
//     it nothing. It needs to close stdin after the one message or its result,
//     keep the receiver until exit and stdout close, call end(), and only then
//     takeFinal(). Its finish() also runs when the drain timer expires with
//     stdout still open: that is not a clean end. The other connectors have
//     no end(), so the call has to be optional.
//   - Turn state. The supervisor clears run.turn at the result. A child that
//     then fails to exit cleanly must still report an unknown outcome.
//   - Identity. The supervisor needs an Engine home, a role token and a
//     verified binding, and puts a briefing before an unbound message. This
//     process should hold none of those.
//   - Launch: a command line, a guard, a private profile, a pinned binary, and
//     payer checks before the message is sent. Init arrives only after it, and
//     apiKeySource none proves neither a subscription nor that extra usage is
//     off.
//   - Wire. No pinned CLI has been run with zero tools. It may list built-in
//     plugins, or send thinking, status or rate-limit rows, or an assistant row
//     without a session id. All of those refuse here until a qualification run
//     shows which are real. The same goes for a stop or terminal reason that
//     SETTLED does not list.
//   - Broker. review-turns.cjs quotes a body of up to 4096 bytes inside a
//     longer prompt, which can pass MAX_MESSAGE.
const { isAbsolute } = require('node:path')
const fm = require('./first-mate-protocol.cjs')
const { Refused, need } = require('./crew-supervisor.cjs')

// A-006's initial restriction on one outbound message.
const MAX_MESSAGE = 4096
// The terminal text first-mate-protocol.cjs keeps: a 4096-byte body and the
// broker's own first line.
const MAX_ANSWER = 4200
// All of stdout. The answer comes twice and JSON can escape a byte to six.
const MAX_OUTPUT = 128 * 1024

const usable = (text, max) => typeof text === 'string' && text.trim() !== '' && text.isWellFormed() &&
  !text.includes('\0') && !text.includes('\uFFFD') && Buffer.byteLength(text) <= max
const empty = v => Array.isArray(v) && v.length === 0
const absent = v => v === undefined || v === null
const oneOf = (...ok) => v => absent(v) || ok.includes(v)
const none = v => absent(v) || empty(v)

// What an answer's metadata may say if it is whole. Lists of what is allowed,
// so a value nobody has seen refuses.
const SETTLED = {
  stop_reason: oneOf('end_turn'), terminal_reason: oneOf('completed'), aborted: oneOf(false), is_error: oneOf(false),
  error: absent, errors: none, permission_denials: none, parent_tool_use_id: absent,
}
const MODES = { permissionMode: oneOf('default'), permission_mode: oneOf('default') }

// Whether every field that `rules` names is acceptable, at the top of the row
// and anywhere inside it. A list of what is left to read, not recursion: the
// row's depth is the child's to choose.
function agrees(row, rules) {
  const left = [row]
  while (left.length) {
    for (const [key, value] of Object.entries(left.pop())) {
      if (Object.hasOwn(rules, key) && !rules[key](value)) return false
      if (value !== null && typeof value === 'object') left.push(value)
    }
  }
  return true
}

// Like the private account parser, compare the number of JSON member
// separators with the members that survived parsing. Arrays are valid here,
// but their indexes are not JSON members. Escaped aliases count as duplicates.
// Walk iteratively, as in agrees().
function parseRow(line) {
  let members = 0
  const row = JSON.parse(line)
  const left = [row]
  while (left.length) {
    const value = left.pop()
    if (!value || typeof value !== 'object') continue
    if (!Array.isArray(value)) members += Object.keys(value).length
    for (const item of Object.values(value)) left.push(item)
  }
  const separators = line.replace(/"(?:[^"\\]|\\.)*"/g, '').match(/:/g)
  return members === (separators?.length ?? 0) ? row : null
}

function disabled() { throw new Refused('disabled') }

function session({ resume, isolatedWorktree } = {}) {
  need(resume === undefined, 'resume')
  need(typeof isolatedWorktree === 'string' && isAbsolute(isolatedWorktree), 'worktree')
  const split = fm.splitter(MAX_OUTPUT)
  // Validate before the shared splitter can replace malformed bytes.
  // A final incomplete sequence also lacks the required newline at end().
  const decoder = new TextDecoder('utf-8', { fatal: true })
  // new -> sent -> ready -> answered -> done -> ended
  let phase = 'new', refused, bytes = 0, whole = true, withdrawn = false
  let started, answer, final
  const refuse = reason => {
    refused = reason
    answer = final = undefined
    return { kind: 'refused', reason }
  }

  function accept(line) {
    let x
    try { x = parseRow(line) } catch { return refuse('malformed') }
    if (x === null || typeof x !== 'object' || Array.isArray(x)) return refuse('malformed')
    if (phase === 'done') return refuse('after-result')
    if (typeof x.type === 'string' && x.type.startsWith('control_')) return refuse('control')
    const e = fm.project(line)
    if (x.type === 'system' && x.subtype === 'init') {
      if (e.kind !== 'init' || phase !== 'sent') return refuse('init')
      if (!agrees(x, MODES)) return refuse('mode')
      if (x.cwd !== isolatedWorktree || x.apiKeySource !== 'none' || !empty(x.tools) ||
        !empty(x.mcp_servers) || !empty(x.plugins)) return refuse('isolation')
      started = e.session
      phase = 'ready'
      return e
    }
    if (!agrees(x, MODES)) return refuse('mode')
    if (x.type === 'user') return refuse('tool')
    if (x.type !== 'assistant' && x.type !== 'result') return refuse('unexpected')
    if (phase === 'sent') return refuse('before-init')
    if (x.type === 'assistant') {
      const blocks = x.message?.content
      if (Array.isArray(blocks) && blocks.some(b => typeof b?.type === 'string' && b.type.includes('tool'))) return refuse('tool')
      if (phase !== 'ready' || e.kind !== 'assistant' || e.omitted || e.blocks.length !== 1 ||
        x.session_id !== started || !agrees(x, SETTLED) || !usable(e.blocks[0].text, MAX_ANSWER)) return refuse('content')
      answer = e.blocks[0].text
      phase = 'answered'
      return undefined
    }
    if (e.kind !== 'result' || e.session !== started) return refuse('terminal')
    if (!e.error) {
      if (x.subtype !== 'success' || phase !== 'answered' || x.result !== answer || !agrees(x, SETTLED)) return refuse('terminal')
      final = { event: e, text: answer }
    }
    answer = undefined
    phase = 'done'
    return e
  }

  return {
    get refused() { return refused },
    // Nothing here ever waits on the owner.
    get pending() { return [] },
    open() { return [] },
    push(chunk) {
      if (refused) return []
      const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
      if (!data.length) return []
      // Not held for a later line: its start would be read as part of the turn.
      if (phase === 'new') return [refuse('outside-turn')]
      if (phase === 'ended') return [refuse('after-result')]
      bytes += data.length
      if (bytes > MAX_OUTPUT) return [refuse('oversized')]
      try { decoder.decode(data, { stream: true }) } catch { return [refuse('malformed')] }
      whole = data.at(-1) === 10
      const out = []
      for (const line of split.push(data).lines) {
        const e = accept(line)
        if (e) out.push(e)
        if (refused) break
      }
      return out
    },
    send(text) {
      if (refused) return { refused: 'session' }
      if (phase !== 'new') return { refused: 'sent' }
      if (!usable(text, MAX_MESSAGE)) return { refused: 'message' }
      phase = 'sent'
      return { line: fm.encodeUser(text) }
    },
    answer() { return { refused: refused ? 'session' : 'unknown' } },
    // Part of the contract. No event here ever asks for it.
    decline(id) { return fm.encodeDecline(id) },
    // One message has no turn to end and keep. Stopping the child is the way
    // out, and an answer the host tried to interrupt is not given later.
    interrupt() {
      withdrawn = true
      return { refused: refused ? 'session' : 'unsupported' }
    },
    expire() { return [] },
    end({ code, signal } = {}) {
      if (refused || phase === 'ended') return []
      if (phase !== 'done' || !whole) return [refuse('incomplete')]
      if (code !== 0 || (signal ?? null) !== null) return [refuse('exit')]
      phase = 'ended'
      return []
    },
    takeFinal(event) {
      if (phase !== 'ended' || refused || withdrawn || !final || final.event !== event) return undefined
      const { text } = final
      final = undefined
      return text
    },
  }
}

const connector = Object.freeze({ checkOptions: disabled, plan: disabled, session })

module.exports = { MAX_MESSAGE, MAX_ANSWER, MAX_OUTPUT, connector }
