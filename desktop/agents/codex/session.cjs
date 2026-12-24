'use strict'
// One conversation with Codex, over a program that is running already.
//
// What it gives and says is in agents/shape.cjs. It has these as well, until every agent does:
//   record, fates, limits    what was said and done, what became of messages, and how much of the plan is used
//
// Codex says it has a message before its model does. It has read one only when that comes back under Marlotte's id, and
// that is `began`. It runs one sent twice twice, so nothing here sends a message again by itself.
const { wire } = require('./wire.cjs')
const { guidance } = require('./guidance.cjs')
const { programs } = require('./programs.cjs')
const { clean } = require('../shown.cjs')
const { wrong, ours, limits } = require('./account.cjs')
const { action, idOf } = require('./actions.cjs')
const { ask, real } = require('./asks.cjs')
const { shown, settings } = require('./modes.cjs')
const { toolbox } = require('./toolbox.cjs')
const past = require('./record.cjs')

const OLDEST = [0, 174, 0]
const older = agent => { const v = /\/(\d+)\.(\d+)\.(\d+)/.exec(agent)?.slice(1).map(Number); return !v || (v.map((n, i) => n - OLDEST[i]).find(Boolean) ?? 0) < 0 }
const VERSION = '1'
const input = ({ text, pictures = [] }) => [...pictures.map(url => ({ type: 'image', url })), ...(text ? [{ type: 'text', text }] : [])]

class Conversation {
  constructor({ write, on, folder, session, instructions, tools, mode, model, thinking, wait, pause = 500, keep = [], git, programs: allowed = {}, launched }) {
    Object.assign(this, { on, folder: real(folder), session, instructions, thread: session, pause, keep, project: real(git ?? folder), allowed, permissions: launched.permissions })
    this.wire = wire({ write, says: (...m) => this.says(...m), asks: (...m) => this.asks(...m), wait, pause })
    this.call = this.wire.call
    this.plan = limits()
    this.ours = toolbox(tools)
    this.now = { mode: shown.some(m => m.value === mode) ? mode : 'ask', model, thinking }
    this.models = []
    // Messages it was handed and hasn't said it read, and those it has.
    this.given = new Set()
    this.read = new Set()
    // What it asked, what it is doing, and its helpers' threads by the action that started each.
    this.waiting = new Map()
    this.asked = new Set()
    this.acting = new Map()
    this.helpers = new Map()
    // The turn under way: its id once that is known, `message` it was started with, `lost` when nobody answered that,
    // `did` when it has done anything, and `stopping`, with `why` when it wasn't the person.
    this.turn = undefined
    // Why nothing more may be said to it, once that is so.
    this.blocked = undefined
    this.gone = false
    this.queue = Promise.resolve()
  }

  // ---- Starting ----
  async open() {
    try { return await this.begin() } catch (error) {
      const said = String(error.message).slice(0, 600)
      if (/no rollout found|thread not found/i.test(said)) return { refused: 'gone' }
      if (/active writer/i.test(said)) return { refused: 'still-running' }
      return { refused: 'didnt-start', said }
    }
  }
  async begin() {
    const { call, folder, session, now } = this
    const hello = await call('initialize', { clientInfo: { name: 'marlotte', title: 'Marlotte', version: VERSION }, capabilities: { experimentalApi: true, requiredHumanApproval: true } })
    if (older(hello.userAgent)) return { refused: 'too-old', said: OLDEST.join('.') }
    this.wire.tell('initialized')
    // Before any of the conversation is given to it.
    const account = wrong(await call('account/read', { refreshToken: false }))
    if (account) return account
    const settings = await call('config/read', { cwd: folder, includeLayers: true })
    if (!ours(settings, this.permissions)) return { refused: 'limits-differ', said: 'Codex would use other limits here than the ones Marlotte sets, so it wasn’t started.' }
    const { all, unread } = programs(settings, this.project, folder), unasked = all.filter(p => typeof this.allowed[p.id] !== 'boolean')
    if (unasked.length) return { refused: 'asks-first', programs: unasked.map(({ server, ...p }) => p) }
    for (const name of unread) this.on({ kind: 'note', said: `didn’t start “${clean(name)}”, which this project names, as Marlotte can’t show what it would do.` })
    const rules = guidance(folder, settings.config.project_doc_max_bytes)
    if (rules) this.on({ kind: 'note', said: `was given this project’s own rules: ${rules.files.map(clean).join(', ')}.${rules.cut ? ' They were too long, so the end was left out.' : ''}` })
    this.models = (await call('model/list')).data.filter(m => !m.hidden)
    // Marlotte's own words come after the project's.
    const told = [rules?.text, this.instructions, await this.ours.instructions()].filter(Boolean).join('\n\n')
    const how = { cwd: folder, config: { mcp_servers: Object.fromEntries(all.filter(p => this.allowed[p.id]).map(p => [p.name, p.server])) } }
    // It isn't told its permissions here. Started with one that may write, Codex marks the project as trusted in the
    // person's own settings.
    const out = session ? await call('thread/resume', { ...how, threadId: session, developerInstructions: told, excludeTurns: true })
      : await call('thread/start', { ...how, developerInstructions: told, dynamicTools: await this.ours.offered() })
    // It answers with whose model it would use, whatever it was asked for.
    if (out.modelProvider !== 'openai') return { refused: 'billed-apart', said: String(out.modelProvider) }
    this.thread = out.thread.id
    const has = name => this.models.some(m => m.model === name)
    if (!has(now.model)) now.model = has(out.model) ? out.model : (this.models.find(m => m.isDefault) ?? this.models[0])?.model ?? out.model
    this.fit()
    await this.look()
    return { session: this.thread, folder: out.cwd, can: this.can() }
  }
  its() { return this.models.find(m => m.model === this.now.model) }
  // A level that this model doesn't have is its own usual one.
  fit() { const m = this.its(); if (!m?.supportedReasoningEfforts.some(e => e.reasoningEffort === this.now.thinking)) this.now.thinking = m?.defaultReasoningEffort }
  can() {
    return {
      modes: shown, ...this.now,
      models: this.models.map(m => ({ value: m.model, name: m.displayName, about: m.description, thinking: m.supportedReasoningEfforts.map(e => ({ value: e.reasoningEffort, about: e.description })) })),
      questions: { when: 'always', several: false }, plan: true, join: true, limits: true, commands: [], pictures: (this.its()?.inputModalities ?? ['text', 'image']).includes('image'),
    }
  }
  async look() { try { this.plan.set(await this.call('account/rateLimits/read')) } catch { this.plan.unread() } }
  // It holds from the next turn: `next` says that one is under way now, under what was chosen before.
  choose(what, value) {
    const from = { mode: shown, model: this.can().models, thinking: this.can().models.find(m => m.value === this.now.model)?.thinking ?? [] }[what]
    if (!from?.some(x => x.value === value)) throw Error('Unavailable')
    this.now[what] = value
    if (what === 'model') this.fit()
    return { ok: true, can: this.can(), ...(this.turn ? { next: true } : {}) }
  }

  // ---- What the person says ----
  inLine(fn) { const next = this.queue.then(fn); this.queue = next.catch(() => {}); return next }
  send(message) { return this.inLine(() => this.give(message)) }
  // Why nothing may be said to it now, whatever its plan has left.
  bars() { return this.gone ? { refused: 'ended' } : this.blocked ? { refused: this.blocked } : this.turn?.stopping ? { refused: 'stopping' } : undefined }
  async give(message) {
    const { given } = this, barred = this.bars()
    if (barred) return barred
    if (this.turn && !this.turn.id && !await this.locate(true)) return this.bars() ?? { refused: 'waiting' }
    // Before each one, those that join a turn as well: they are paid for too.
    await this.look()
    const no = () => this.bars() ?? this.plan.stops(this.now.model)
    const stops = no()
    if (stops) return stops
    given.add(message.id)
    try {
      if (this.turn?.id && await this.join(message)) return { ok: true }
      const late = no()
      if (late) { given.delete(message.id); return late }
      return await this.start(message)
    } catch (error) {
      // Refused, it has none of it. With no answer, its record may say.
      if (!error.lost) { given.delete(message.id); return { refused: 'failed', said: error.message.slice(0, 600) } }
      if (this.turn?.lost) await this.locate()
      return await this.settle([message.id]) ? { ok: true } : { unsure: true }
    }
  }
  // False once that turn is over: then the message begins one.
  async join({ id, ...message }) {
    try { await this.steer(message, id); return true } catch (error) {
      if (error.lost) throw error
      return false
    }
  }
  steer(message, id) { return this.call('turn/steer', { threadId: this.thread, expectedTurnId: this.turn.id, ...(id ? { clientUserMessageId: id } : {}), input: input(message) }) }
  async start({ id, ...message }) {
    const own = this.turn ??= { did: false }
    own.message = id
    try {
      const out = await this.call('turn/start', { threadId: this.thread, clientUserMessageId: id, input: input(message), ...settings(this.now, this.permissions) })
      if (this.turn === own) own.id = out.turn.id
      return { ok: true }
    } catch (error) {
      // With no answer it may be under way, so it is a turn until something says it isn't.
      if (error.lost) own.lost = true
      else if (this.turn === own && !own.id) this.turn = undefined
      throw error
    }
  }
  // Which turn it is, for one whose start wasn't answered. False when that can't be told. When the record has none, there
  // is none, but only with `sure`: just after the start it may not have been written yet.
  async locate(sure) {
    const own = this.turn
    let found
    try { found = await past.turnOf(this.call, this.thread, own.message) } catch { /* nobody can tell */ }
    if (this.turn !== own || own.id) return true
    if (found?.status === 'inProgress') { own.id = found.id; this.under(own); return true }
    if (found !== null || !sure) return false
    this.turn = undefined
    if (own.stopping) this.on({ kind: 'turn', how: own.why ?? 'stopped' })
    await this.settle([...this.given])
    return true
  }
  async stop() {
    if (!this.turn) return { refused: 'state' }
    this.turn.stopping = true
    void this.press(this.turn)
    return { ok: true }
  }
  interrupt(own) { this.call('turn/interrupt', { threadId: this.thread, turnId: own.id }).catch(() => {}) }
  // Until it has stopped. One that goes on all the same is for the host to end, as it may be spending.
  async press(own) {
    if (own.pressing) return
    own.pressing = true
    for (let tries = 0; tries < 6; tries++) {
      if (own.id) this.interrupt(own)
      else if (own.lost) void this.locate(true)
      await new Promise(go => setTimeout(go, this.pause * 2 ** tries))
      if (this.turn !== own || this.gone) return
    }
    own.pressing = false
    this.on({ kind: 'unstopped' })
  }
  // Asks the record about messages it was given and hasn't said it read. True when it has them all.
  async settle(ids) {
    const { given } = this
    let found
    try { found = await past.fates(this.call, this.thread, ids) } catch { found = {} }
    let all = true
    for (const id of ids) {
      if (!given.has(id)) { all &&= this.read.has(id); continue }
      const how = found[id]
      if (how && !['never', 'unsure'].includes(how)) { this.began(id); continue }
      all = false
      // With the program there and nothing under way, what isn't in the record never got to it.
      if (how === 'never' && !this.turn && !this.gone) { given.delete(id); this.on({ kind: 'unread', id }) }
    }
    return all
  }
  began(id) { if (this.given.delete(id)) { this.read.add(id); this.on({ kind: 'began', id }) } }

  // ---- What it asks ----
  asks(method, params, id) {
    const key = JSON.stringify(id)
    // An answer goes by its number, so a second one with the same number could take the answer to the first.
    if (this.asked.has(key)) { this.withdraw(one => one.id === id); return false }
    this.asked.add(key)
    const over = !this.turn || (params.threadId === this.thread && params.turnId && this.turn.id && params.turnId !== this.turn.id)
    if (method === 'item/tool/call') { if (over || params.namespace !== 'marlotte') return false; void this.ours.call(params).then(out => this.wire.reply(id, out)); return }
    const made = ask(method, params, this.keep), action = this.acting.get(params.itemId)
    if (!made) return false
    const cannot = over ? 'was asked for something outside a turn. It was told no.' : made.cannot ?? (made.card.kind === 'edit' && !action ? 'was asked to change files without being told which. It was told no.' : undefined)
    if (cannot) { this.wire.reply(id, made.no); this.on({ kind: 'note', said: cannot }); return }
    this.waiting.set(key, { id, made })
    this.on({ kind: 'asks', ask: key, card: made.card, ...(action ? { action } : {}), ...this.parent(params.threadId) })
  }
  // `how` is allow, deny or one of the card's `always`.
  answer(key, { how, answers, said } = {}) {
    const one = this.waiting.get(key)
    if (!one) return { refused: 'state' }
    if (!['allow', 'deny', ...one.made.card.always?.map(a => a.value) ?? []].includes(how)) throw Error('Unavailable')
    this.waiting.delete(key)
    this.wire.reply(one.id, one.made.with(how, answers))
    // Its protocol has no place for why. It is told in the same turn, if that goes on.
    const why = said?.trim()
    if (how !== 'deny' || !why || !this.turn?.id) return { ok: true }
    if (this.bars() ?? this.plan.stops(this.now.model)) this.on({ kind: 'note', said: 'didn’t get your reason, as nothing more can be said in this turn.' })
    else this.steer({ text: `[From Marlotte: the owner said no to what you just asked, and wrote this.]\n\n${why}` }).catch(() => this.on({ kind: 'note', said: 'didn’t get your reason, as the turn had ended.' }))
    return { ok: true }
  }
  withdraw(test) { for (const [key, one] of this.waiting) if (test(one)) { this.waiting.delete(key); this.on({ kind: 'withdrawn', ask: key }) } }

  // ---- What it says ----
  parent(id) { return this.helpers.has(id) ? { parent: this.helpers.get(id) } : {} }
  did() { if (this.turn) this.turn.did = true }
  item(i, ended, from) {
    const own = from === this.thread, { on } = this
    if (i.type === 'userMessage') return own && i.clientId ? this.began(i.clientId) : undefined
    if (i.type === 'agentMessage') {
      if (own && ended && i.text.trim()) { this.did(); on({ kind: 'said', id: idOf(from, i.id), text: i.text.trim() }) }
      return
    }
    if (i.type === 'contextCompaction') return own && ended ? on({ kind: 'compacted' }) : undefined
    const a = action(i, ended)
    if (!a) return
    this.did()
    for (const id of a.helpers ?? []) this.helpers.set(id, a.use)
    if (ended) this.acting.delete(a.use)
    else this.acting.set(a.use, a)
    on({ kind: ended ? 'did' : 'doing', action: a, ...this.parent(from) })
  }
  says(method, p) {
    if (method === 'serverRequest/resolved') return this.withdraw(one => one.id === p.requestId)
    if (method === 'account/rateLimits/updated') { this.plan.update(p.rateLimits); this.on({ kind: 'limits' }); return this.guard() }
    if (method === 'account/updated') return this.moved(p)
    if (method === 'item/started' || method === 'item/completed') return p.threadId === this.thread || this.helpers.has(p.threadId) ? this.item(p.item, method === 'item/completed', p.threadId) : undefined
    if (p.threadId === this.thread) this.told(method, p)
  }
  told(method, p) {
    const { on } = this
    switch (method) {
      case 'turn/started':
        this.turn ??= { did: false }
        this.turn.id = p.turn.id
        return this.under(this.turn)
      case 'turn/completed': return this.ends(p.turn)
      case 'item/agentMessage/delta': this.did(); return on({ kind: 'writing', id: idOf(this.thread, p.itemId), text: p.delta })
      case 'turn/plan/updated': return on({ kind: 'did', action: { use: 'todo ' + p.turnId, kind: 'todo', items: p.plan.map(({ step, status }) => ({ text: step, state: { completed: 'done', inProgress: 'running' }[status] ?? 'waiting' })), output: '' } })
      case 'error': return p.willRetry ? on({ kind: 'trying', said: p.error.message }) : undefined
      case 'model/rerouted': return on({ kind: 'changed', model: p.toModel })
    }
  }
  halt(why) { const { turn } = this; if (!turn) return; if (!turn.stopping) turn.why = why; void this.stop() }
  // A turn is known to be under way. One Marlotte didn't start, or lost sight of, wasn't checked just before.
  under(own) {
    if (own.stopping) { this.interrupt(own); void this.press(own); return }
    this.guard()
    if (!own.message || own.lost) void this.recheck()
  }
  async recheck() {
    const own = this.turn
    await this.look()
    const no = this.plan.stops(this.now.model)
    if (own && no && this.turn === own) this.halt(no.refused)
  }
  // From here on it would be paid with credits.
  guard() { if (this.turn && this.plan.spending(this.now.model)) this.halt('plan-used-up') }
  // The person signed out, or in another way, while it ran.
  moved({ authMode, planType }) {
    const type = { chatgpt: 'chatgpt', apikey: 'apiKey' }[authMode] ?? authMode
    this.blocked = (type ? wrong({ account: { type, planType } }) : { refused: 'signed-out' })?.refused
    if (this.blocked) return this.halt(this.blocked)
    // It may be another account, with other limits.
    this.plan.unread()
    void this.recheck()
  }
  ends({ id, status, error }) {
    if (this.turn?.id && this.turn.id !== id) return
    const was = this.turn ?? {}, info = error?.codexErrorInfo
    this.turn = undefined
    this.withdraw(() => true)
    this.acting.clear()
    if (info === 'unauthorized' || info?.responseStreamConnectionFailed?.httpStatusCode === 401) this.blocked = 'signed-out'
    const failed = () => this.blocked ?? (info === 'usageLimitExceeded' ? 'plan-used-up' : 'failed')
    this.on({ kind: 'turn', how: was.why ?? ({ completed: 'answered', interrupted: 'stopped' }[status] ?? failed()), ...(error ? { said: error.message } : {}), ...(was.did ? { did: true } : {}) })
    if (this.given.size) void this.inLine(() => this.settle([...this.given]))
  }
  // Nothing it had been given can be told of now. Its record says, once it runs again.
  ended(said = '') {
    this.gone = true
    this.wire.end(said.trim().slice(-600))
    this.withdraw(() => true)
    for (const id of this.given) this.on({ kind: 'unsure', id })
    this.given.clear()
    this.turn = undefined
  }
  record() { return past.record(this.call, this.thread) }
  fates(ids) { return past.fates(this.call, this.thread, ids) }
  async limits() { await this.look(); return this.plan.now }
}

function connect(options) {
  const c = new Conversation(options)
  return { line: text => c.wire.line(text), ...Object.fromEntries(['open', 'send', 'stop', 'answer', 'choose', 'ended', 'record', 'fates', 'limits'].map(name => [name, (...given) => c[name](...given)])) }
}

module.exports = { connect }
