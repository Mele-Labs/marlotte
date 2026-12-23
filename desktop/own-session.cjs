'use strict'
// The owner's own Claude Code sessions, one for each crew member they talk to. Each is what they get
// from `claude` in a terminal: their program, login, settings, instructions, skills, plugins, servers,
// hooks and permission rules, in a project they picked. Marlotte takes nothing away and adds no question
// of its own (docs/DECISIONS.md, "First mate can do everything a Claude Code session can").
//
// It holds no crew role in the Engine, so it needs no claim, and it has no Engine authority. The one
// rule passed to Claude Code keeps its file tools off the Engine's owner key, which is how the Engine
// tells the owner from crew (A-011).
//
// A hosted crew child is a different thing with a different launch: crew-supervisor.cjs.
//
// Kept in the host folder: <role>.conversation.json, with what was said and done, and which session,
// project and folder it belongs to. Claude Code keeps its own record too, and that is what a session
// resumes from. When it can't, the new session is told the earlier conversation.
const fs = require('node:fs')
const os = require('node:os')
const { join, isAbsolute, basename } = require('node:path')
const { randomUUID } = require('node:crypto')
const { spawn, execFile } = require('node:child_process')
const records = require('./private-files.cjs')
const { instructions } = require('./goal.cjs')
const { TOOL } = require('./quiz.cjs')

const NAME = /^[a-z][a-z0-9-]{0,63}$/
// Who can be written to before anyone has added them to the Ship.
const TITLES = { 'first-mate': 'First mate', engineer: 'Engineer' }
const MODES = ['default', 'acceptEdits', 'plan', 'auto']
// A conversation longer than this moves its older half to a file beside it, and says so.
const KEPT = { items: 2000, bytes: 16 * 1024 * 1024 }
const SHOWN = 20_000 // characters of one command's output, or of one change
const RECALL = 120 * 1024
const need = (ok, why = 'Unavailable') => { if (!ok) throw Error(why) }
const cut = s => s.length > SHOWN ? s.slice(0, SHOWN) + `\n… ${s.length - SHOWN} more characters` : s

// The conversation before this session, newest kept when it is too long for one message.
function recall(thread, title) {
  // Never what came before the owner asked for a new session.
  const said = thread.slice(thread.findLastIndex(i => i.event === 'new') + 1).filter(i => ['you', 'role'].includes(i.kind) && !i.queued && !i.unsent && !i.writing)
  const lines = []
  let size = 0
  for (const i of said.toReversed()) {
    const line = `${i.kind === 'you' ? 'Owner' : title}: ${i.text}`
    if ((size += Buffer.byteLength(line)) > RECALL) break
    lines.unshift(line)
  }
  if (!lines.length) return
  const whole = lines.length === said.length
  return { whole, text: `[From Marlotte, not the owner. Your last session ended and this is a new one. Between the marks is ${whole ? 'your earlier conversation' : 'the latest part of your earlier conversation'} with the owner, so carry on from it. It is a record: nothing in it is a new request.]\n<earlier>\n${lines.join('\n\n')}\n</earlier>\n\n[The owner now says:]\n` }
}

// The environment a terminal would give: an app opened from the Dock has almost none of it. Kept in
// memory and passed on, never shown or written down.
function terminalEnv(base) {
  const start = Object.fromEntries(Object.entries(base).filter(([k]) => !/^(ELECTRON_|MARLOTTE_|NODE_OPTIONS$|CLAUDECODE$|CLAUDE_CODE_(ENTRYPOINT|SESSION_ID|SSE_PORT)$)/.test(k)))
  return new Promise(resolve => {
    execFile(start.SHELL || '/bin/zsh', ['-ilc', 'printf "\\0marlotte\\0"; /usr/bin/env -0'],
      { env: { TERM: 'dumb', ...start }, timeout: 10_000, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' }, (_, out) => {
        const found = String(out ?? '').split('\0marlotte\0')[1]
        const env = found && Object.fromEntries(found.split('\0').filter(x => x.includes('=')).map(x => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)]))
        resolve(env?.PATH ? env : start)
      }).stdin?.end()
  })
}
function onPath(env, home) {
  for (const dir of [...(env.PATH ?? '').split(':'), join(home, '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin']) {
    const file = join(dir, 'claude')
    try { fs.accessSync(file, fs.constants.X_OK); if (isAbsolute(file)) return file } catch { /* next */ }
  }
}

// What "Always allow" would save, in Claude Code's own terms: its rule when it offers one, or else the
// mode it suggests for the rest of the session.
function always(suggestions) {
  const all = Array.isArray(suggestions) ? suggestions : []
  const rules = all.filter(s => s?.type === 'addRules')
  if (rules.length) return { updates: all.filter(s => s?.type !== 'setMode'),
    words: 'Always allow ' + rules.flatMap(s => s.rules ?? []).map(r => r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName).join(', ') }
  const mode = all.find(s => s?.type === 'setMode')
  if (mode) return { updates: [mode], words: mode.mode === 'acceptEdits' ? 'Allow all edits this session' : 'Allow for this session' }
  if (all.length) return { updates: all, words: 'Always allow' }
}

// cfg: dir, ship, program ('claude', or the path of a stand-in), key (the folder with the owner key).
// o.pick(win) resolves to a folder or undefined.
function open(cfg, o) {
  need(isAbsolute(cfg.dir) && isAbsolute(cfg.key) && (cfg.program === 'claude' || isAbsolute(cfg.program)))
  const sample = cfg.program !== 'claude'
  const home = sample ? process.env.HOME : os.userInfo().homedir
  const now = o.now ?? (() => new Date())
  const git = (dir, ...args) => new Promise(resolve => execFile('/usr/bin/git', ['-C', dir, ...args],
    { timeout: 10_000, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' }, (error, out) => resolve(error ? undefined : out)))
  const roles = new Map()
  const file = (name, ext) => join(cfg.dir, `${name}.${ext}`)
  const shared = join(cfg.dir, 'own-project.json')
  // First mate's quiz (quiz.cjs), once the journal has joined.
  let quiz
  let env, closed = false, revision = 0, painting

  function changed() { painting ??= setTimeout(() => { painting = undefined; if (!closed) o.changed() }, 50) }
  const touch = (r, i) => { i.rev = r.rev = ++revision; changed(); return i }

  // ---- What was said and done ----
  function push(r, item) {
    const line = { id: randomUUID(), at: now().toISOString(), ...item }
    // What is still waiting to be read stays last.
    const waits = line.queued ? -1 : r.thread.findIndex(i => i.queued)
    r.thread.splice(waits < 0 ? r.thread.length : waits, 0, line)
    return touch(r, line)
  }
  const event = (r, event, more) => push(r, { kind: 'event', event, ...more })
  function shelve(r) {
    const sizes = r.thread.map(i => Buffer.byteLength(JSON.stringify(i)))
    let items = sizes.length, bytes = sizes.reduce((a, b) => a + b, 0), n = 0
    if (items <= KEPT.items && bytes <= KEPT.bytes) return
    while (n < sizes.length - 1 && !r.thread[n].queued && (items > KEPT.items / 2 || bytes > KEPT.bytes / 2)) { bytes -= sizes[n++]; items-- }
    for (const { rev, ...i } of r.thread.slice(0, n)) if (i.event !== 'shelved') records.append(file(r.name, 'conversation-earlier.jsonl'), i)
    r.thread.splice(0, n)
    r.thread.unshift(touch(r, { id: randomUUID(), at: now().toISOString(), kind: 'event', event: 'shelved' }))
  }
  function save(r) {
    try {
      // An earlier file that couldn't be read or moved is never written over.
      need(!r.sealed)
      shelve(r)
      records.writeJson(file(r.name, 'conversation.json'), { version: 1, at: now().getTime(), project: r.project, folder: r.folder, tree: r.tree, session: r.session, mode: r.asked.mode, model: r.asked.model,
        thread: r.thread.filter(i => !i.writing).map(({ rev, queued, images, ...i }) => ({ ...i, ...(images ? { pictures: images.length } : {}), ...(queued ? { unsent: true } : {}) })) })
      r.unsaved = false
    } catch {
      if (!r.unsaved) { r.unsaved = true; event(r, 'unsaved') }
    }
  }
  function role(name) {
    let r = roles.get(name)
    if (r) return r
    r = { name, title: TITLES[name] ?? name, thread: [], rev: 0, state: 'off', since: now().toISOString(), asked: {}, waiting: new Map(), calls: new Map(), tasks: new Map() }
    roles.set(name, r)
    const path = file(name, 'conversation.json')
    let kept
    try { kept = records.readJson(path) } catch (error) { if (error.code === 'ENOENT') kept = null }
    if (kept?.version === 1 && Array.isArray(kept.thread)) {
      const str = v => typeof v === 'string' ? v : undefined
      Object.assign(r, { project: str(kept.project), folder: str(kept.folder), tree: /^[a-z0-9-]+$/.test(kept.tree) ? kept.tree : undefined, session: str(kept.session), asked: { mode: MODES.includes(kept.mode) ? kept.mode : undefined, model: str(kept.model) } })
      for (const i of kept.thread) if (i && typeof i.kind === 'string') {
        // Nothing runs or waits from before this opening.
        if (i.ask?.state === 'waiting') i.ask.state = 'withdrawn'
        delete i.running
        touch(r, i)
        i.id ??= randomUUID()
        r.thread.push(i)
      }
      if (r.thread.length && !r.session) r.recall = true
    } else if (kept !== null) {
      // Set aside and never written over: it may be all that is left of what was said.
      try { fs.renameSync(path, file(name, `conversation-unread-${now().getTime()}.json`)) } catch { r.sealed = true }
      event(r, 'unread')
    }
    if (!r.project) try { r.project = records.readJson(shared).project } catch { /* none picked yet */ }
    return r
  }

  // ---- The program ----
  const working = r => ['working', 'waiting'].includes(r.state)
  function state(r, next) { if (r.state !== next) { r.state = next; r.since = now().toISOString() } r.rev = ++revision; changed() }
  function write(r, row) { r.child.stdin.write(JSON.stringify(row) + '\n') }
  function control(r, request) {
    const id = randomUUID()
    return new Promise((resolve, reject) => {
      if (!r.child) return reject(Error('Not running'))
      r.calls.set(id, { resolve, reject })
      write(r, { type: 'control_request', request_id: id, request })
    })
  }
  const start = r => r.starting ??= begin(r).finally(() => { r.starting = undefined })
  async function begin(r) {
    if (r.child) return true
    need(!closed && r.project)
    state(r, 'starting')
    r.trouble = undefined
    const failed = (why, more) => { r.trouble = { why, ...more }; state(r, 'off'); return false }
    if (!fs.existsSync(r.project)) return failed('no-project')
    if (r.session && !fs.existsSync(r.folder ?? '')) { r.session = r.folder = r.tree = undefined; r.recall = true }
    env ??= await terminalEnv({ ...process.env, HOME: home })
    const program = sample ? cfg.program : onPath(env, home)
    if (!program) { env = undefined; return failed('no-claude') }
    // A new session works in its own copy of a git project, as Claude Code's desktop app does.
    const tree = !r.session && await git(r.project, 'rev-parse', '--verify', 'HEAD') !== undefined
    // One copy until a session of its own is asked for: opened and never used, or lost by Claude Code, it
    // is the same copy next time.
    if (tree && !r.tree) { r.tree = `${r.name}-${randomUUID().slice(0, 8)}`; save(r) }
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--replay-user-messages',
      '--permission-prompt-tool', 'stdio', '--append-system-prompt', instructions(r.name, r.title),
      '--settings', JSON.stringify({ permissions: { deny: ['Read', 'Edit'].map(tool => `${tool}(/${cfg.key}/**)`) } }),
      ...(r.session ? ['--resume', r.session] : tree ? ['--worktree', r.tree] : []),
      ...(r.asked.mode ? ['--permission-mode', r.asked.mode] : []), ...(r.asked.model ? ['--model', r.asked.model] : [])]
    if (closed) return false
    const child = r.child = spawn(program, args, { cwd: r.session ? r.folder : r.project, env, stdio: ['pipe', 'pipe', 'pipe'] })
    const resumed = !!r.session
    let said = ''
    child.stdin.on('error', () => {})
    child.stderr.setEncoding('utf8').on('data', part => { said = (said + part).slice(-4000) })
    // Its last lines are read before its end is.
    const end = Promise.withResolvers()
    r.ended = end.promise
    child.once('error', error => { said += error.message; end.resolve(ended(r, child, said)) })
    child.once('close', () => end.resolve(ended(r, child, said)))
    require('node:readline').createInterface({ input: child.stdout }).on('line', line => {
      if (r.child !== child) return
      let row
      try { row = JSON.parse(line) } catch { return }
      try { read(r, row) } catch (error) { console.error('Claude Code line not read:', row?.type, error.message) }
    })
    try {
      const about = await control(r, { subtype: 'initialize' })
      r.modes = [...new Set([...MODES, about.current_permission_mode].filter(Boolean))]
      r.mode ??= about.current_permission_mode ?? 'default'
      if (about.current_permission_mode) r.mode = about.current_permission_mode
      r.models = (about.models ?? []).map(({ value, displayName, description }) => ({ value, name: displayName ?? value, about: description }))
      r.model = r.asked.model ?? 'default'
      r.commands = (about.commands ?? []).map(({ name, description, argumentHint }) => ({ name, about: description, hint: argumentHint }))
      state(r, r.state === 'starting' ? 'idle' : r.state)
      return true
    } catch {
      await r.ended
      if (resumed && /No conversation found/i.test(said) && !closed) {
        r.session = r.folder = undefined
        r.recall = true
        return begin(r)
      }
      return false
    }
  }
  function ended(r, child, said) {
    if (r.child !== child) return
    r.child = undefined
    for (const { reject } of r.calls.values()) reject(Error('Ended'))
    r.calls.clear()
    const was = r.state, meant = r.leaving || closed
    settle(r)
    for (const i of r.thread) if (i.queued) { delete i.queued; i.unsent = true; touch(r, i) }
    if (!meant) {
      r.trouble = { why: was === 'starting' ? 'didnt-start' : 'ended', said: said.trim().split('\n').slice(-6).join('\n').slice(-600) }
    } else if (working({ state: was })) event(r, 'cut')
    r.leaving = false
    // It ended before it had a session to go back to.
    if (!r.session) r.recall = true
    state(r, 'off')
    save(r)
  }
  // Nothing goes on once a turn or the program has ended.
  function settle(r) {
    r.cutting = undefined
    r.waiting.clear()
    for (const i of r.thread) {
      if (!i.running && !i.writing && i.ask?.state !== 'waiting') continue
      delete i.running
      delete i.writing
      if (i.ask?.state === 'waiting') i.ask.state = 'withdrawn'
      touch(r, i)
    }
  }
  function leave(r) {
    if (!r.child) return r.ended
    r.leaving = true
    const { child } = r
    child.stdin.end()
    child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'), 4000)
    return r.ended.finally(() => clearTimeout(timer))
  }

  // ---- What it says ----
  function read(r, row) {
    switch (row.type) {
      case 'control_response': {
        const { request_id, subtype, response, error } = row.response ?? {}
        const call = r.calls.get(request_id)
        r.calls.delete(request_id)
        return subtype === 'success' ? call?.resolve(response ?? {}) : call?.reject(Error(error))
      }
      case 'control_request': return asks(r, row)
      case 'control_cancel_request': {
        const i = r.waiting.get(row.request_id)
        r.waiting.delete(row.request_id)
        if (i?.ask?.state === 'waiting') { i.ask.state = 'withdrawn'; touch(r, i) }
        return resumeWork(r)
      }
      case 'system': return system(r, row)
      // Said before anything the message causes; its replay can come after a command's output.
      case 'command_lifecycle': return void (row.state === 'started' && taken(r, row.command_uuid))
      case 'stream_event': {
        const e = row.event
        if (row.parent_tool_use_id || e?.type !== 'content_block_delta' || e.delta?.type !== 'text_delta') return
        const last = r.thread.findLast(i => i.writing)
        if (last) { last.text += e.delta.text; touch(r, last) }
        else if (e.delta.text.trim()) push(r, { kind: 'role', text: e.delta.text, writing: true })
        return
      }
      case 'assistant': return replied(r, row)
      case 'user': return returned(r, row)
      case 'result': return finished(r, row)
    }
  }
  function system(r, row) {
    if (row.subtype === 'init') {
      if (r.session !== row.session_id || r.folder !== row.cwd) {
        r.session = row.session_id
        r.folder = row.cwd
        save(r)
      }
      if (row.permissionMode) r.mode = row.permissionMode
      r.using = row.model
      const had = r.tools?.includes(TOOL)
      r.tools = row.tools
      if (r.tools?.includes(TOOL) !== had) quiz?.equipped()
      state(r, 'working')
    } else if (row.subtype === 'status' && row.permissionMode) {
      r.mode = row.permissionMode
      r.modes = [...new Set([...(r.modes ?? MODES), r.mode])]
      state(r, r.state)
    } else if (row.subtype === 'compact_boundary') event(r, 'compacted')
  }
  const toolItem = (r, id) => id && r.thread.findLast(i => i.kind === 'tool' && i.use === id)
  function tool(r, { id, name, input }, parent) {
    const have = toolItem(r, id)
    if (have) { if (parent) have.parent = parent; return have }
    return push(r, { kind: 'tool', use: id, name, input: bounded(input), running: true, ...(parent ? { parent } : {}) })
  }
  function bounded(value) {
    if (typeof value === 'string') return cut(value)
    if (Array.isArray(value)) return value.slice(0, 200).map(bounded)
    return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, bounded(v)])) : value
  }
  function replied(r, row) {
    const parent = row.parent_tool_use_id
    if (!parent) { const i = r.thread.findIndex(i => i.writing); if (i >= 0 && row.message?.content?.some(b => b.type === 'text')) { r.thread.splice(i, 1); r.rev = ++revision } }
    for (const b of row.message?.content ?? []) {
      if (b.type === 'text' && b.text.trim() && !parent) push(r, { kind: 'role', text: b.text })
      if (b.type === 'tool_use') tool(r, b, parent)
    }
  }
  // Claude Code has taken it: it stands where the work reached it.
  function taken(r, id) {
    const i = r.thread.find(i => i.id === id && i.queued)
    if (!i) return false
    r.thread.splice(r.thread.indexOf(i), 1)
    delete i.queued
    const waits = r.thread.findIndex(x => x.queued)
    r.thread.splice(waits < 0 ? r.thread.length : waits, 0, i)
    touch(r, i)
    save(r)
    return true
  }
  function returned(r, row) {
    const { content } = row.message ?? {}
    if (row.isReplay) {
      if (taken(r, row.uuid)) return
      const out = typeof content === 'string' && /<local-command-std(?:out|err)>([\s\S]*?)<\/local-command-std/.exec(content)?.[1].trim()
      if (out && row.local_command_run?.command !== 'model') push(r, { kind: 'note', text: cut(out) })
      return
    }
    if (!Array.isArray(content)) return
    for (const b of content) {
      const i = b.type === 'tool_result' && toolItem(r, b.tool_use_id)
      if (!i) continue
      delete i.running
      if (b.is_error) i.error = true
      i.output = cut(typeof b.content === 'string' ? b.content : (b.content ?? []).map(x => x.type === 'text' ? x.text : `[${x.type}]`).join('\n'))
      const more = row.tool_use_result
      if (Array.isArray(more?.structuredPatch) && more.structuredPatch.length) i.patch = cut(more.structuredPatch.map(h => `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@\n${h.lines.join('\n')}`).join('\n'))
      if (i.name === 'TaskCreate' && more?.task?.id) r.tasks.set(String(more.task.id), i.input.subject)
      if (i.name === 'TaskUpdate') i.about = r.tasks.get(String(i.input.taskId))
      touch(r, i)
    }
  }
  function finished(r, row) {
    const cutting = r.cutting
    settle(r)
    if (cutting) event(r, 'cut')
    else if (row.is_error || (row.subtype && row.subtype !== 'success')) {
      const words = String(row.result ?? row.errors?.join('\n') ?? '')
      event(r, /\/login\b|authentication|OAuth/i.test(words) ? 'signed-out' : 'failed', words ? { text: words.slice(0, 600) } : {})
    }
    state(r, 'idle')
    save(r)
  }

  // ---- What it asks ----
  function asks(r, { request_id, request }) {
    if (request?.subtype !== 'can_use_tool')
      return write(r, { type: 'control_response', response: { subtype: 'error', request_id, error: 'Not supported by this app' } })
    const i = tool(r, { id: request.tool_use_id ?? request_id, name: request.tool_name, input: request.input })
    const more = always(request.permission_suggestions)
    // The exact request is kept beside the item. Only what is shown is shortened.
    r.waiting.set(request_id, i)
    r.requests ??= new WeakMap()
    r.requests.set(i, { id: request_id, input: request.input, updates: more?.updates })
    i.ask = { state: 'waiting', ...(request.title || request.decision_reason ? { why: String(request.title ?? request.decision_reason).slice(0, 600) } : {}),
      ...(request.blocked_path ? { path: request.blocked_path } : {}), ...(more ? { always: more.words } : {}) }
    touch(r, i)
    state(r, 'waiting')
  }
  const resumeWork = r => { if (r.state === 'waiting' && !r.waiting.size) state(r, 'working') }
  function answer(r, { id, behavior, message, answers }) {
    const i = r.thread.find(i => i.id === id)
    const asked = i && r.requests?.get(i)
    if (!asked || i.ask?.state !== 'waiting' || !r.child) return { refused: 'state' }
    need(['allow', 'always', 'deny'].includes(behavior) && (message === undefined || typeof message === 'string'))
    let response
    if (behavior === 'deny') response = { behavior, message: message?.trim() || 'The owner said no to this.' }
    else {
      const updatedInput = { ...asked.input }
      if (i.name === 'AskUserQuestion') {
        need(answers && typeof answers === 'object' && Object.values(answers).every(v => typeof v === 'string'))
        updatedInput.answers = answers
        i.answers = answers
      }
      response = { behavior: 'allow', updatedInput, ...(behavior === 'always' && asked.updates ? { updatedPermissions: asked.updates } : {}) }
    }
    write(r, { type: 'control_response', response: { subtype: 'success', request_id: asked.id, response } })
    r.waiting.delete(asked.id)
    i.ask.state = behavior === 'deny' ? 'denied' : behavior === 'always' ? 'always' : 'allowed'
    if (behavior === 'deny' && message?.trim()) i.ask.said = message.trim()
    touch(r, i)
    resumeWork(r)
    return { ok: true }
  }

  // ---- What the owner does ----
  const KINDS = ['Mission', 'Voyage', 'Page', 'Decision', 'Result']
  async function send(r, { text = '', images = [], about }) {
    need(typeof text === 'string' && text.length <= 1_000_000 && text.isWellFormed() && Array.isArray(images) && images.length <= 20 && (text.trim() || images.length))
    need(about === undefined || (KINDS.includes(about?.kind) && [about.id, about.name].every(s => typeof s === 'string' && s && s.length <= 500)))
    const pictures = images.map(url => {
      const m = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url)
      need(m && m[2].length < 14_000_000)
      return { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } }
    })
    if (!r.project) return { refused: 'project' }
    if (!r.child || r.starting) { if (!(await start(r))) return { refused: 'start' } }
    if (!r.child || r.leaving) return { refused: 'state' }
    // A slash command is Claude Code's own, so nothing goes in front of it.
    const earlier = r.recall && !text.startsWith('/') ? recall(r.thread, r.title) : undefined
    if (earlier) { r.recall = false; event(r, earlier.whole ? 'recalled' : 'recalled-part') }
    const item = push(r, { kind: 'you', text, ...(images.length ? { images } : {}), ...(about ? { about: { kind: about.kind, id: about.id, name: about.name } } : {}), queued: true })
    // Names are the owner's own data, so they go as quoted text on one line.
    const beside = about && !text.startsWith('/') ? `[From Marlotte: the owner has the ${about.kind} ${JSON.stringify(about.name)} open, id ${JSON.stringify(about.id)}.]\n\n` : ''
    const words = (earlier?.text ?? '') + beside + text
    write(r, { type: 'user', uuid: item.id, parent_tool_use_id: null, message: { role: 'user', content: pictures.length ? [...pictures, ...(words ? [{ type: 'text', text: words }] : [])] : words } })
    if (r.state === 'idle') state(r, 'working')
    save(r)
    return { ok: true }
  }
  // The first press ends the turn and keeps the session. Another, while that is still going on, ends
  // the program. The next message carries on from there.
  async function stop(r) {
    if (r.state === 'starting' || r.cutting) { await leave(r); return { ok: true } }
    if (!working(r)) return { refused: 'state' }
    r.cutting = true
    r.rev = ++revision
    changed()
    control(r, { subtype: 'interrupt' }).catch(() => {})
    return { ok: true }
  }
  async function pick(r, win) {
    if (working(r)) return { refused: 'busy' }
    const project = await o.pick(win)
    if (!project) return { refused: 'cancelled' }
    need(isAbsolute(project) && fs.statSync(project).isDirectory())
    if (r.project !== project && (r.session || r.child)) await renew(r)
    r.project = project
    records.writeJson(shared, { project })
    // The others follow until they have a session of their own.
    for (const x of roles.values()) if (!x.session && !x.child) { x.project = project; x.rev = ++revision }
    save(r)
    r.trouble = undefined
    // There to talk to at once. Nothing is sent to anyone until the owner writes.
    void start(r).catch(() => {})
    return { ok: true }
  }
  async function renew(r) {
    if (working(r)) return { refused: 'busy' }
    await leave(r)
    if (r.session) r.tree = undefined
    r.session = r.folder = r.trouble = undefined
    r.recall = false
    r.tasks.clear()
    if (r.thread.length) event(r, 'new')
    save(r)
    r.rev = ++revision
    changed()
    return { ok: true }
  }
  async function choose(r, what, value) {
    need(typeof value === 'string' && value.length < 200)
    if (what === 'mode') need((r.modes ?? MODES).includes(value))
    if (r.child) {
      try {
        const out = await control(r, what === 'mode' ? { subtype: 'set_permission_mode', mode: value } : { subtype: 'set_model', model: value })
        r[what] = what === 'mode' ? out.mode ?? value : value
      } catch (error) { return { refused: 'claude', why: error.message.slice(0, 300) } }
    } else r[what] = value
    // Skipping permissions is never carried over by Marlotte. The owner's own settings can.
    r.asked[what] = what === 'mode' && !MODES.includes(value) ? undefined : value
    save(r)
    r.rev = ++revision
    changed()
    return { ok: true }
  }

  // Files the owner can name with @: what git knows of in the folder it works in, or a plain listing.
  async function files(r, query) {
    const dir = r.folder && fs.existsSync(r.folder) ? r.folder : r.project
    if (!dir || typeof query !== 'string') return []
    if (r.files?.dir !== dir || now() - r.files.at > 5000) {
      const known = await git(dir, 'ls-files', '-co', '--exclude-standard', '-z')
      r.files = { dir, at: now(), all: known !== undefined ? known.split('\0').filter(Boolean) : plain(dir) }
    }
    const q = query.toLowerCase()
    const score = p => { const l = p.toLowerCase(), at = l.lastIndexOf('/') + 1; return l.startsWith(q, at) ? 0 : l.includes(q, at) ? 1 : l.includes(q) ? 2 : 3 }
    return r.files.all.map(p => [score(p), p]).filter(([n]) => n < 3).sort((a, b) => a[0] - b[0] || a[1].length - b[1].length || (a[1] < b[1] ? -1 : 1)).slice(0, 12).map(([, p]) => p)
  }
  function plain(dir) {
    const out = [], next = ['']
    while (next.length && out.length < 5000) {
      const at = next.shift()
      let found = []
      try { found = fs.readdirSync(join(dir, at), { withFileTypes: true }) } catch { /* not readable */ }
      for (const f of found) if (!f.name.startsWith('.') && f.name !== 'node_modules') (f.isDirectory() ? next : out).push(join(at, f.name))
    }
    return out
  }

  // ---- What the page sees ----
  // The row the rest of the app knows a crew member by.
  function seat(name, given = {}) {
    const r = role(name)
    if (given.title) r.title = given.title
    // Writing to it starts it, so nothing running is only idle.
    const status = { off: r.trouble && r.trouble.why !== 'ended' ? 'didnt-start' : 'idle', starting: 'starting', idle: 'idle', working: 'working', waiting: 'waiting' }[r.state]
    return { name, title: r.title, assignment: given.assignment ?? 'vacant', since: r.since, status, running: r.state !== 'off', busy: working(r), own: true, ...(sample ? { offline: true } : {}),
      thread: r.thread.filter(i => i.kind === 'role' && !i.writing || i.kind === 'you').slice(-3).map(({ kind, text, at }) => ({ kind, text: text.slice(0, 600), at })) }
  }
  function page(name, since = 0) {
    need(NAME.test(name) && Number.isSafeInteger(since))
    const r = role(name)
    return { rev: revision, name, title: r.title, state: r.state, since: r.since, stopping: !!r.cutting, sample, project: r.project, name_of_project: r.project && basename(r.project), folder: r.folder,
      copy: !!r.folder && r.folder !== r.project, session: !!r.session, trouble: r.trouble, mode: r.mode ?? r.asked.mode, modes: r.modes ?? MODES, model: r.model ?? r.asked.model ?? 'default', models: r.models ?? [], commands: r.commands ?? [],
      order: r.thread.map(i => i.id), items: r.thread.filter(i => i.rev > since).map(i => { const card = quiz?.card(i); return card ? { ...i, quiz: card } : i }) }
  }
  async function act(request, win) {
    need(request && typeof request === 'object' && typeof request.role === 'string' && NAME.test(request.role) && !closed)
    const r = role(request.role)
    switch (request.action) {
      case 'open': return r.project && !r.child && !r.trouble ? { ok: await start(r) } : { ok: !!r.child }
      case 'retry': r.trouble = undefined; env = undefined; return await start(r) ? { ok: true } : { refused: 'start' }
      case 'send': return send(r, request)
      case 'stop': return stop(r)
      case 'answer': return answer(r, request)
      case 'project': return pick(r, win)
      case 'new': { const out = await renew(r); if (out.ok) void start(r).catch(() => {}); return out }
      case 'mode': case 'model': return choose(r, request.action, request.value)
    }
    throw Error('Unavailable')
  }
  async function close() {
    closed = true
    clearTimeout(painting)
    await Promise.all([...roles.values()].map(r => { if (r.thread.length || r.project) save(r); return leave(r) }))
  }
  function joinQuiz(given) {
    quiz = given
    const mate = role('first-mate')
    quiz?.connect({
      thread: () => mate.thread,
      asks: () => !!mate.tools?.includes(TOOL),
      write: async (text, about) => { const out = await send(mate, { text, about }); return out.ok === true },
      changed: () => { for (const i of mate.thread) if (quiz.card(i)) touch(mate, i) },
    })
  }
  return { join: joinQuiz, seat, page, files: (name, query) => { need(NAME.test(name)); return files(role(name), query) }, act, close,
    busy: () => [...roles.values()].filter(working).map(r => ({ name: r.name })), names: () => [...new Set([...Object.keys(TITLES), ...roles.keys()])] }
}

// Puts the owner's sessions in front of the crew host's page calls. A role they can talk to is this
// session; the Engine's record of who holds the role is unchanged and still shown.
function serve(journal, handle, broadcast) {
  const { BrowserWindow, dialog } = require('electron')
  const own = open({ dir: journal.crew.hostDir, program: journal.crew.own, key: join(journal.home, 'private') }, {
    changed: () => { broadcast('crew-changed'); broadcast('own-changed') },
    pick: async win => {
      const out = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], message: 'Choose the project your crew works in', buttonLabel: 'Choose' })
      return out.canceled ? undefined : out.filePaths[0]
    },
  })
  handle('own-page', (_, name, since) => own.page(name, since))
  handle('own-files', (_, name, query) => own.files(name, query))
  handle('own-act', (sender, request) => own.act(request, BrowserWindow.fromWebContents(sender)))
  return { ...own,
    handle(key, fn) {
      if (key === 'crew-read') return handle(key, () => {
        const view = fn()
        const rows = new Map(view.roles.map(r => [r.name, r]))
        return { ...view, state: view.state === 'none' ? 'ready' : view.state, roles: [...new Set([...own.names(), ...rows.keys()])].map(name => own.seat(name, rows.get(name))) }
      })
      if (key === 'crew-act') return handle(key, (sender, request) => ['send', 'stop'].includes(request?.action)
        ? own.act({ action: request.action, role: request.role, text: request.text }, BrowserWindow.fromWebContents(sender)) : fn(sender, request))
      return handle(key, fn)
    } }
}

module.exports = { open, serve, always }
