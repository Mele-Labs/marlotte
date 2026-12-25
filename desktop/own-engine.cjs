'use strict'
// The Engine's record of one of the owner's conversations with a crew member. The owner's words go
// through the enrolled bridge as the owner. A crew member's go through the CLI under the binding its
// session holds, so the Engine records each side as who said it.
//
// The Engine keeps a message of 1 to 4096 bytes. Longer words are kept in parts, cut at paragraphs,
// each after the first a reply to the first, and read back as the one message they were.
const { join } = require('node:path')
const { execFile } = require('node:child_process')

const MOST = 4096
const bytes = s => Buffer.byteLength(s)

// The parts, which joined are the words again.
function parts(text) {
  const out = []
  let rest = text.trim()
  while (bytes(rest) > MOST) {
    let size = 0, end = 0
    for (const c of rest) { if ((size += bytes(c)) > MOST) break; end += c.length }
    const most = rest.slice(0, end)
    const at = ['\n\n', '\n', ' '].map(s => { const n = most.lastIndexOf(s); return n > 0 ? n + s.length : 0 }).find(n => n && most.slice(0, n).trim())
    const cut = at ?? end
    out.push(rest.slice(0, cut))
    rest = rest.slice(cut)
  }
  out.push(rest)
  return out.filter(p => p.trim())
}

// What the owner attached or had open is part of what they said, so it is written under the words. So are the
// name of who wrote it when that is the app and not the owner, and the `keys` of what the message carries (own-session.cjs), which leaves the Engine's own record of what reached them.
// On one line, whatever is in it.
const line = (word, value) => `[${word}: ${JSON.stringify(value).replace(/[\u2028\u2029]/g, c => c === '\u2028' ? '\\u2028' : '\\u2029')}]`
// What the owner picked in a Page: its words as they saw them, and the blocks they are in.
const passage = p => typeof p?.text === 'string' && !!p.text.trim() && p.text.length <= 1_000_000 && p.text.isWellFormed() && Array.isArray(p.blocks) && p.blocks.length <= 10_000 && p.blocks.every(b => typeof b === 'string' && b && b.length <= 100) &&
  (p.revision === undefined || Number.isSafeInteger(p.revision) && p.revision > 0) && [p.words, p.behind].every(x => x === undefined || x === true)
// The owner ran a command from a crew member's message: which one, and in a reply to that, how it ended and
// what it printed. `ran.of` is the Engine's id for the message it was in.
const ran = run => `[Ran: ${JSON.stringify(run)}]`, ended = end => `[Ended: ${JSON.stringify(end)}]`
// Read back without a pattern that can start over: this is every message saved, whatever a command printed.
const more = line => ['From', 'Attached', 'Open', 'Carries', 'Typed'].some(word => line.startsWith(`[${word}: [`)) && line.endsWith(']]')
// The words, and the lines under them, after an empty one. Undefined when there are none.
function split(body) {
  const lines = body.split('\n')
  let at = lines.length
  while (at && more(lines[at - 1])) at--
  if (at === lines.length || at === 1 || at && lines[at - 1]) return
  return { words: lines.slice(0, Math.max(0, at - 1)).join('\n'), under: lines.slice(at) }
}
// Words that look like one of Marlotte's own lines themselves are the owner's, so the last line says where theirs
// end: `Typed`, their length. It is the last one written, so nothing they type can stand in for it.
function said(text, { pictures, about, keys, from }) {
  const words = text.trim()
  const under = [...(from ? [line('From', [from])] : []), ...(pictures?.length ? [line('Attached', pictures)] : []), ...(about ? [line('Open', [about.kind, about.name, about.id, ...(about.passage ? [about.passage] : [])])] : []), ...(keys?.length ? [line('Carries', keys)] : []),
    ...(split(words) || words.startsWith('[Ran: {') ? [line('Typed', [words.length])] : [])]
  return [words, under.join('\n')].filter(Boolean).join('\n\n')
}
function typed(body) {
  const at = body.lastIndexOf('\n') + 1, n = +(/^\[Typed: \[(\d{1,9})\]\]$/.exec(body.slice(at))?.[1] ?? NaN)
  if (!(n + 2 <= at) || body.slice(n, n + 2) !== '\n\n') return
  const under = body.slice(n + 2, at).split('\n').filter(Boolean)
  return under.every(l => more(l) && !l.startsWith('[Typed')) ? { words: body.slice(0, n), under } : undefined
}
function heard(body) {
  const own = typed(body)
  if (!own && body.startsWith('[Ran: {')) try {
    // Inside the first part every quote is escaped, so this can only be where the second begins.
    const at = body.indexOf('}][Ended: {"'), first = at < 0 ? body : body.slice(0, at + 2)
    if (first.endsWith('}]')) {
      const { of, block, folder, command } = JSON.parse(first.slice(6, -1))
      if (typeof command === 'string') {
        let how = {}
        // Part of it may be all that came. How it ended isn't known then.
        if (at >= 0) try { how = done(JSON.parse(body.slice(at + 10, -1))) } catch { /* as if it never came */ }
        return { kind: 'run', of, block, folder, command, ...how }
      }
    }
  } catch { /* words like any other */ }
  const { words, under } = own ?? split(body) ?? {}
  if (!under) return { text: body }
  const out = { text: words }
  try {
    for (const l of under) {
      if (l.startsWith('[Typed')) return { text: body }
      const value = JSON.parse(l.slice(l.indexOf(' ') + 1, -1))
      if (l.startsWith('[From')) out.from = String(value[0])
      else if (l.startsWith('[Attached')) out.pictures = value.map(String)
      else if (l.startsWith('[Carries')) out.keys = value.map(String)
      else out.about = { kind: String(value[0]), name: String(value[1]), id: String(value[2]), ...(passage(value[3]) ? { passage: value[3] } : {}) }
    }
  } catch { return { text: body } }
  return out
}

const done = ({ code, ms, stopped, closed, left, dropped, unrun, output }) => ({ code, ms, output: String(output), ...(dropped ? { dropped: String(dropped) } : {}), ...(left ? { left: Number(left) } : {}), ...(unrun ? { unrun: String(unrun) } : {}), ...(stopped ? { stopped: true } : {}), ...(closed ? { closed: true } : {}) })

// `cli` and `home` are the packager's. Every answer has a `state`: ok or posted; offline, refused and
// ended kept nothing; unknown may have been kept, and only the same words under the same key may follow.
function engine({ cli, home, native, submit }) {
  const token = claim => join(home, 'bindings', claim + '.token')
  const run = (claim, op, input, key, v = 1) => new Promise(resolve => {
    const child = execFile(cli, ['--json', 'call', op, '--op-version', String(v), '--binding', token(claim), ...(key ? ['--idempotency-key', key] : []), '--input', '-'],
      { env: { MARLOTTE_FLEET_HOME: home, PATH: '/usr/bin:/bin' }, timeout: 10_000, maxBuffer: 8 * 1024 * 1024 }, (error, out) => {
        if (error?.code === 2) return resolve({ state: 'offline' })
        let reply
        try { reply = JSON.parse(out) } catch { return resolve({ state: 'unknown' }) }
        if (reply.ok === true && reply.receipt?.op === op && reply.receipt.caller?.binding) return resolve({ state: 'ok', result: reply.result, binding: reply.receipt.caller.binding })
        const { code, reason } = reply.error ?? {}
        if (['binding_ended', 'unknown_binding'].includes(reason) || error?.code === 64) return resolve({ state: 'ended' })
        resolve({ state: reply.ok === false && code && !['internal', 'outcome_unknown'].includes(code) ? 'refused' : 'unknown', code })
      })
    child.stdin.on('error', () => {})
    child.stdin.end(JSON.stringify(input))
  })
  // One message, whatever its length. An outcome nobody saw is asked for again under its own key.
  async function whole(id, text, post, first) {
    const messages = []
    let thread, seq
    for (const [n, body] of parts(text).entries()) {
      const once = () => post(body, `${id}-${n + 1}`, first ?? messages[0])
      let out = await once()
      if (out.state === 'unknown') { const again = await once(); if (again.state === 'posted') out = again }
      // With its first part kept, the rest may only follow under the same keys.
      if (out.state !== 'posted') return { state: messages.length ? 'unknown' : out.state, code: out.code }
      messages.push(out.message)
      ;({ thread, seq } = out)
    }
    return { state: 'posted', thread, messages, seq }
  }
  const bridge = async call => {
    let out
    try { out = await call() } catch { return { state: 'unknown' } }
    return out.state === 'unavailable' ? { state: 'offline' } : out.state === 'unsupported' ? { state: 'refused', code: 'unsupported' } : out
  }
  return {
    token,
    // Who the Engine says holds this claim's role now.
    async holder(claim, ship, role) {
      const out = await run(claim, 'crew.roles', { scope: { ship } })
      if (out.state !== 'ok') return out
      const { holder } = out.result.roles.find(r => r.ship === ship && r.name === role) ?? {}
      return holder && holder.binding === out.binding ? { state: 'ok', holder } : { state: 'ended' }
    },
    // Everything after a message the reader already has.
    async read(role, after) {
      const messages = []
      let thread
      for (let next = after; ;) {
        const out = await bridge(() => native.readConversation(role, next || undefined))
        if (out.state !== 'ok') return out
        thread = out.thread
        messages.push(...out.messages)
        if (!out.next_after) return { state: 'ok', thread, messages }
        next = out.next_after
      }
    },
    // `after` makes it a later part of that message.
    tell: (role, id, text, after) => whole(id, text, (body, key, first) => bridge(() => submit(() => native.postConversation(role, body, key, first))), after),
    answer: (claim, thread, id, text) => whole(id, text, async (body, key, first) => {
      const out = await run(claim, 'threads.post', { thread, kind: 'message', body, ...(first ? { reply_to: first } : {}) }, key)
      return out.state === 'ok' ? { state: 'posted', thread, message: out.result.message, seq: out.result.seq } : out
    }),
    // Records that a step is a crew member's to do, under this claim's role. The same key records it once.
    assign: async (claim, { voyage, step, role, key }) => {
      const once = () => run(claim, 'voyage.record', { voyage, kind: 'assignment', level: 'recorded', body: { step, holder: { role } } }, key, 2), out = await once()
      return (out.state === 'unknown' ? await once() : out).state
    },
    // The session has been given everything up to this message.
    seen: (claim, thread, through) => run(claim, 'threads.mark_read', { thread, through }, 'seen-' + through),
  }
}

module.exports = { engine, parts, said, heard, passage, ran, ended }
