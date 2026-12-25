'use strict'
// One conversation with Claude Code, over a program that is running already. What it gives and says is in
// agents/shape.cjs. Until own-session.cjs uses this, it reads the same lines itself (docs/design/any-agent/claude-moves.md).
//
// Claude Code reads what it is given in the order it was given, and passes over an id it has had before. It says it
// begins on a message before anything that message causes.
const { randomUUID } = require('node:crypto')
const { action, ended } = require('./actions.cjs')
const { ask } = require('./asks.cjs')

const MODES = [
  { value: 'default', name: 'Manual', about: 'Asks before it changes files or runs commands' },
  { value: 'acceptEdits', name: 'Accept edits', about: 'Changes files without asking' },
  { value: 'plan', name: 'Plan', about: 'Reads and plans, and changes nothing' },
  { value: 'auto', name: 'Auto', about: 'Asks only when something looks risky' },
]
// These run only where the person's own settings say so, and aren't offered.
const THEIRS = { bypassPermissions: { name: 'Bypass permissions', about: 'Never asks' }, dontAsk: { name: 'Don’t ask', about: 'Refuses what your settings don’t already allow' } }
const picture = url => { const [, media_type, data] = /^data:([^;]+);base64,(.*)$/s.exec(url); return { type: 'image', source: { type: 'base64', media_type, data } } }
const printed = text => /<local-command-std(?:out|err)>([\s\S]*?)<\/local-command-std/.exec(text)?.[1].trim()

class Conversation {
  constructor({ write, on, tools, model, folder }) {
    Object.assign(this, { on, tools, folder, put: row => write(JSON.stringify(row) + '\n') })
    this.now = { mode: 'default', model: model ?? 'default' }
    this.calls = new Map()
    this.waiting = new Map()
    this.acting = new Map()
    this.declined = new Set()
    // Messages it was handed and hasn't begun on.
    this.given = new Set()
    this.turn = undefined
    this.gone = false
  }
  control(request) {
    const id = randomUUID()
    return new Promise((resolve, reject) => {
      if (this.gone) return reject(Error('Ended'))
      this.calls.set(id, { resolve, reject })
      this.put({ type: 'control_request', request_id: id, request })
    })
  }
  reply(id, response) { this.put({ type: 'control_response', response: { subtype: 'success', request_id: id, response } }) }
  refuse(id, error) { this.put({ type: 'control_response', response: { subtype: 'error', request_id: id, error } }) }

  // ---- Starting and choosing ----
  async open() {
    let about
    try { about = await this.control({ subtype: 'initialize' }) } catch (error) {
      return /No conversation found/i.test(error.message) ? { refused: 'gone' } : { refused: 'didnt-start', said: error.message }
    }
    // Before any message is given to it.
    if (!about.account?.subscriptionType) {
      const { apiKeySource, tokenSource, apiProvider } = about.account ?? {}
      const from = [apiKeySource, tokenSource, apiProvider].find(x => x && !['none', 'firstParty'].includes(x))
      return from ? { refused: 'billed-apart', said: from } : { refused: 'signed-out' }
    }
    this.now.mode = about.current_permission_mode ?? this.now.mode
    this.models = (about.models ?? []).map(({ value, displayName, description }) => ({ value, name: displayName ?? value, about: description }))
    this.commands = (about.commands ?? []).map(({ name, description, argumentHint }) => ({ name, about: description, hint: argumentHint }))
    return { can: this.can() }
  }
  can() {
    const { mode } = this.now, own = MODES.some(m => m.value === mode) ? [] : [{ value: mode, ...(THEIRS[mode] ?? { name: mode }) }]
    return { ...this.now, modes: [...MODES, ...own], models: this.models, commands: this.commands, questions: { when: 'always', several: true }, plan: true, pictures: true, join: true, limits: false }
  }
  async choose(what, value) {
    const from = { mode: this.can().modes, model: this.models }[what]
    if (!from?.some(x => x.value === value)) throw Error('Unavailable')
    try {
      const out = await this.control(what === 'mode' ? { subtype: 'set_permission_mode', mode: value } : { subtype: 'set_model', model: value })
      this.now[what] = what === 'mode' ? out.mode ?? value : value
      return { ok: true, can: this.can() }
    } catch (error) { return { refused: 'failed', said: error.message.slice(0, 300) } }
  }

  // ---- What the person says ----
  send({ id, text, pictures = [] }) {
    if (this.gone) return { refused: 'ended' }
    this.given.add(id)
    this.put({ type: 'user', uuid: id, parent_tool_use_id: null, message: { role: 'user', content: pictures.length ? [...pictures.map(picture), ...(text ? [{ type: 'text', text }] : [])] : text } })
    return { ok: true }
  }
  stop() {
    if (!this.turn && !this.given.size) return { refused: 'state' }
    this.stopping = true
    this.control({ subtype: 'interrupt' }).catch(() => {})
    return { ok: true }
  }
  began(id) {
    if (!this.given.delete(id)) return false
    this.turn ??= { did: false }
    this.on({ kind: 'began', id })
    return true
  }

  // ---- What it asks ----
  // A message to Marlotte's own tools, which are this session's.
  async serves(id, { server_name, message }) {
    const reply = server_name === 'marlotte' && this.tools?.answer ? await this.tools.answer(message)
      : { jsonrpc: '2.0', id: message?.id ?? null, error: { code: -32601, message: 'No such server' } }
    if (!this.gone) this.reply(id, { mcp_response: reply ?? { jsonrpc: '2.0', result: {}, id: 0 } })
  }
  asks({ request_id: id, request }) {
    if (request?.subtype === 'mcp_message') return void this.serves(id, request).catch(error => {
      console.error('Marlotte’s tools not answered:', error.message)
      if (!this.gone) this.refuse(id, 'Marlotte couldn’t answer this. Look at what’s there before you do it again.')
    })
    if (request?.subtype !== 'can_use_tool') return this.refuse(id, 'Not supported by this app')
    const { action, parent } = this.does({ id: request.tool_use_id ?? id, name: request.tool_name, input: request.input }), one = ask(request, action)
    this.waiting.set(id, one)
    this.on({ kind: 'asks', ask: id, card: one.card, action, ...(parent ? { parent } : {}) })
  }
  answer(id, { how, answers, said } = {}) {
    const one = this.waiting.get(id)
    if (!one) return { refused: 'state' }
    if (!['allow', 'deny', ...one.card.always.map(a => a.value)].includes(how)) throw Error('Unavailable')
    const response = one.answer(how, { answers, said })
    this.waiting.delete(id)
    if (how === 'deny') this.declined.add(one.card.use)
    this.reply(id, response)
    return { ok: true }
  }
  withdraw(id) { if (this.waiting.delete(id)) this.on({ kind: 'withdrawn', ask: id }) }

  // ---- What it says ----
  line(text) {
    let row
    try { row = JSON.parse(text) } catch { return }
    try { this.read(row) } catch (error) {
      console.error('Claude Code line not read:', row?.type, error.message)
      // It would wait for ever.
      if (row?.type === 'control_request' && !this.gone) this.refuse(row.request_id, 'Marlotte couldn’t read this request, so nothing was done.')
    }
  }
  read(row) {
    switch (row.type) {
      case 'control_response': {
        const { request_id, subtype, response, error } = row.response ?? {}, call = this.calls.get(request_id)
        this.calls.delete(request_id)
        return subtype === 'success' ? call?.resolve(response ?? {}) : call?.reject(Error(error))
      }
      case 'control_request': return this.asks(row)
      case 'control_cancel_request': return this.withdraw(row.request_id)
      case 'system': return this.system(row)
      // Said before anything the message causes; its replay can come after a command's output.
      case 'command_lifecycle': return void (row.state === 'started' && this.began(row.command_uuid))
      case 'stream_event': {
        const { event } = row
        if (row.parent_tool_use_id || event?.type !== 'content_block_delta' || event.delta?.type !== 'text_delta') return
        this.did()
        return this.on({ kind: 'writing', text: event.delta.text })
      }
      case 'assistant': return this.replied(row)
      case 'user': return this.returned(row)
      case 'result': return this.finished(row)
    }
  }
  system(row) {
    if (row.subtype === 'init') {
      this.folder = row.cwd
      const ours = this.tools && row.mcp_servers?.find(s => s.name === 'marlotte')
      this.on({ kind: 'session', session: row.session_id, folder: row.cwd, using: row.model, offered: row.tools, ...(this.tools && !['connected', 'pending'].includes(ours?.status) ? { toolless: true } : {}) })
      if (row.permissionMode) this.mode(row.permissionMode)
      // Only a key or a helper is named here, and not another provider, so this catches some of it and no more.
      if (row.apiKeySource && row.apiKeySource !== 'none') this.on({ kind: 'billed-apart', said: row.apiKeySource })
    } else if (row.subtype === 'status' && row.permissionMode) this.mode(row.permissionMode)
    else if (row.subtype === 'compact_boundary') this.on({ kind: 'compacted' })
  }
  mode(mode) { if (mode !== this.now.mode) { this.now.mode = mode; this.on({ kind: 'changed', mode }) } }
  did() { if (this.turn) this.turn.did = true }
  // The first word of an action, from its own line or from what it asks, whichever comes first.
  does(block, parent) {
    const have = this.acting.get(block.id)
    if (have) return have
    const one = { action: action(block, this.folder), parent }
    this.acting.set(block.id, one)
    if (!parent) this.did()
    this.on({ kind: 'doing', action: one.action, ...(parent ? { parent } : {}) })
    return one
  }
  replied(row) {
    const parent = row.parent_tool_use_id
    for (const b of row.message?.content ?? []) {
      // Claude Code's own words, not the role's. The end of the turn has them too.
      if (row.error && row.error !== 'max_output_tokens') { if (!parent) this.failing = row.error }
      else if (b.type === 'text' && b.text.trim() && !parent) { this.did(); this.on({ kind: 'said', id: row.uuid, text: b.text.trim() }) }
      if (b.type === 'tool_use') this.does(b, parent ?? undefined)
    }
  }
  returned(row) {
    const { content } = row.message ?? {}
    if (row.isReplay) {
      if (this.began(row.uuid)) return
      const out = typeof content === 'string' && printed(content)
      if (out && row.local_command_run?.command !== 'model') this.on({ kind: 'note', said: out })
      return
    }
    for (const b of Array.isArray(content) ? content : []) {
      const one = b.type === 'tool_result' && this.acting.get(b.tool_use_id)
      if (!one) continue
      this.acting.delete(b.tool_use_id)
      this.on({ kind: 'did', action: ended(one.action, b, row.tool_use_result, this.declined.delete(b.tool_use_id)), ...(one.parent ? { parent: one.parent } : {}) })
    }
  }
  finished(row) {
    const { turn, stopping, failing } = this, failed = row.is_error || (row.subtype && row.subtype !== 'success'), said = String(row.result ?? row.errors?.join('\n') ?? '')
    this.over()
    this.on({ kind: 'turn', how: stopping ? 'stopped' : failed ? failing === 'authentication_failed' ? 'signed-out' : 'failed' : 'answered', ...(failed && said ? { said } : {}), ...(turn?.did ? { did: true } : {}) })
  }
  // Nothing goes on once a turn or the program has ended.
  over() {
    this.turn = this.stopping = this.failing = undefined
    for (const id of [...this.waiting.keys()]) this.withdraw(id)
    this.acting.clear()
    this.declined.clear()
  }
  // All it said has been read by now, and it says so before it begins on a message. So what it hadn't begun on was
  // never read.
  ended(said = '') {
    this.gone = true
    for (const { reject } of this.calls.values()) reject(Error(said.trim().split('\n').slice(-6).join('\n').slice(-600) || 'Ended'))
    this.calls.clear()
    this.over()
    for (const id of this.given) this.on({ kind: 'unread', id })
    this.given.clear()
  }
}

function connect(options) {
  const c = new Conversation(options)
  return Object.fromEntries(['open', 'send', 'stop', 'answer', 'choose', 'line', 'ended'].map(name => [name, (...given) => c[name](...given)]))
}

module.exports = { connect }
