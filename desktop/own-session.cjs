'use strict'
// The owner's own Claude Code sessions, one for each crew member they talk to. Each is what they get
// from `claude` in a terminal: their program, login, settings, instructions, skills, plugins, servers,
// hooks and permission rules, in the Ship's folder. Marlotte takes nothing away and adds no question
// of its own (docs/DECISIONS.md, "First mate can do everything a Claude Code session can").
//
// It holds its crew role in the Engine under a binding of its own (own-role.cjs), so what it says and
// does there is recorded as that role's. That adds an identity and takes nothing away. The one rule
// passed to Claude Code keeps its file tools off the Engine's owner key, which is how the Engine tells
// the owner from crew (A-011).
//
// A hosted crew child is a different thing with a different launch: crew-supervisor.cjs.
//
// What is said is the Engine's (own-engine.cjs): the owner's words are kept there before Claude Code is
// given them, and each reply as soon as it is whole. What was done is in Claude Code's own record
// (own-transcript.cjs). What became of each message is in <role>-messages.own.json (own-messages.cjs).
// <role>.own.json, in the host folder, holds only what to go back to: the session,
// its project, folder and mode, which claim holds the role, and until the Engine is known to have them, a
// reply, the owner's words, or how a command the owner ran from a message ended (command-run.cjs).
const fs = require('node:fs')
const os = require('node:os')
const { join, resolve, isAbsolute, basename, dirname, relative } = require('node:path')
const { randomUUID } = require('node:crypto')
const { spawn, execFile } = require('node:child_process')
const { isDeepStrictEqual } = require('node:util')
const records = require('./private-files.cjs')
const drafts = require('./voyage-drafts.cjs')
const { instructions } = require('./goal.cjs')
const { said, heard, passage } = require('./own-engine.cjs')
const { commands } = require('./command-run.cjs')
const { commandsOf, afterMessages, runIds, recordOf, terminalEnv } = require('./own-runs.cjs')
const { transcript } = require('./own-transcript.cjs')
const messages = require('./own-messages.cjs')
const { quoted, outside, packed } = require('./marks.cjs')
const { selected, recall, runWords, RAN } = require('./recall.cjs')
const { TOOL } = require('./quiz.cjs')
const kept = require('./work.cjs')

const NAME = /^[a-z][a-z0-9-]{0,63}$/
// Who can be written to before anyone has added them to the Ship.
const TITLES = { 'first-mate': 'First mate', engineer: 'Engineer' }
// Said to a message or a start for someone still in the old folder. His words stay in the box.
const CHANGING = { refused: 'busy', why: 'The Ship’s folder is still changing. Try again in a moment.' }
const MODES = ['default', 'acceptEdits', 'plan', 'auto']
const SHOWN = 20_000 // characters of one command's output, or of one change
const AGAIN = 15_000 // before a reply the Engine didn't keep is offered to it again
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const wait = ms => new Promise(go => setTimeout(go, ms).unref())
const { uuidOf } = messages
// What the next message says of a change that was finished (give).
const ENDED = /\[From Marlotte: your last session ended while you were using (\w+)(?: for ("(?:[^"\\]|\\.)*"))?\. It was finished/g
// The action a change was, when its result was never heard.
const unheard = (all, { tool, text }) => all.findLast(i => i.kind === 'tool' && i.name === 'mcp__marlotte__' + tool && i.output === undefined && !i.finished && (typeof i.input.title === 'string' ? i.input.title.slice(0, 200) : undefined) === text)
// Each whole line of a stream. Node's own reader ends one at U+2028 and U+2029 too, which JSON may hold as they are.
function byLine(stream, take) {
  let part = []
  stream.setEncoding('utf8').on('data', s => {
    const [first, ...more] = s.split('\n')
    part.push(first)
    for (const next of more) { take(part.join('')); part = [next] }
  })
}
const need = (ok, why = 'Unavailable') => { if (!ok) throw Error(why) }
const ASKED = 200_000 // of what a permission request would do, which the owner has to be able to read
const cut = (s, most = SHOWN) => s.length > most ? s.slice(0, most) + `\n… ${s.length - most} more characters` : s

// The owner's rule is their Claude subscription and nothing billed apart from it. Claude Code would take
// any of these before it, so they are left out of what a session is given. A project's settings can name them
// too, and are read again while it runs, so its own settings, which come first, have each of them empty.
const PAID = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_PROFILE', 'ANTHROPIC_FEDERATION_RULE_ID', 'ANTHROPIC_ORGANIZATION_ID',
  'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY', 'CLAUDE_CODE_USE_MANTLE', 'CLAUDE_CODE_USE_ANTHROPIC_AWS', 'CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD', 'CLAUDE_CODE_USE_GATEWAY']
const HANDED = ['CLAUDE_CODE_API_KEY_FILE_DESCRIPTOR', 'CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR']
// Where a session sends what is said, by which proxy, with which headers, and whose certificate it takes for
// the server's. The login goes along, so these are the owner's own, from their settings and then their shell
// as in a terminal, and never a project's. These are the ones that Claude Code 2.1.351 follows from a project.
const PROXIES = ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'NO_PROXY'].flatMap(name => [name, name.toLowerCase()])
const WAY = ['ANTHROPIC_BASE_URL', 'ANTHROPIC_CUSTOM_HEADERS', ...PROXIES, 'NODE_EXTRA_CA_CERTS', 'NODE_TLS_REJECT_UNAUTHORIZED']
function way(env, home) {
  let own
  try { own = JSON.parse(fs.readFileSync(join(env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'settings.json'), 'utf8').replace(/^\uFEFF/, '')).env } catch { /* none, or Claude Code can't read it either */ }
  const his = Object.fromEntries(WAY.map(name => [name, own?.[name] ?? env[name] ?? '']))
  // A command that Claude Code runs can take an empty https_proxy to mean none, whatever HTTPS_PROXY says.
  for (const name of PROXIES) his[name] ||= his[name.toUpperCase()] || his[name.toLowerCase()]
  return his
}
// The first thing Claude Code said, without its own lead-in or what to press in its own window. A bare
// error code says nothing to the owner.
const brief = words => {
  const said = words.replace(/^Failed to authenticate[.:]\s*/, '').split(/ · |\n|(?<=[.!?])\s/)[0].replace(/\.$/, '').slice(0, 160)
  return /^(API Error|Please run)/.test(said) ? undefined : said
}
function onPath(env, home) {
  for (const dir of [...(env.PATH ?? '').split(':'), join(home, '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin']) {
    const file = join(dir, 'claude')
    try { fs.accessSync(file, fs.constants.X_OK); if (isAbsolute(file)) return file } catch { /* next */ }
  }
}

// What "Always allow" would save, from Claude Code's own suggestions: `words` for the button, and in `keeps` what each
// one lets it do, its exact rule and how long it lasts. `updates` is what is sent back, and never holds anything that
// isn't said there. Where each `destination` is kept was read from Claude Code 2.1.351: a rule for the project goes in the
// main folder's .claude/settings.local.json, also from a copy of it, and `session` is only in the running program.
const KEPT = { localSettings: 'folder', projectSettings: 'project', userSettings: 'mac', session: 'session', cliArg: 'session' }
function means({ toolName, ruleContent: c }, asked) {
  if (!c) return { short: `every use of ${toolName}`, words: `Every use of ${toolName}` }
  const start = toolName === 'Bash' && /^([^*]+?)(?: \*|:\*)$/.exec(c)?.[1]
  if (start) return { short: start, words: 'Any command that starts with', code: start }
  // Some rules are Claude Code's own words for a kind of command, and no command at all.
  if (toolName === 'Bash') return c === asked.trim() ? c.includes('*') ? { short: 'commands like this one', words: 'Commands like this one, where * stands for anything' } : { short: 'this command', words: 'Exactly this command' } : c.includes('*') ? { short: c, words: 'Commands like', code: c } : asked.includes(c) ? { short: c, words: 'Exactly the command', code: c } : { short: 'this kind of command', words: 'What Claude Code calls', code: c }
  const site = toolName === 'WebFetch' && /^domain:(.+)$/.exec(c)?.[1]
  if (site) return { short: `pages on ${site}`, words: 'Opening any page on', code: site }
  const under = ['Read', 'Edit'].includes(toolName) && /^\/?(.+?)\/\*\*$/.exec(c)?.[1]
  if (under) return { short: `${toolName === 'Read' ? 'reading' : 'editing'} in ${under}`, words: `${toolName === 'Read' ? 'Reading' : 'Editing'} anything in`, code: under }
  return { short: `${toolName}(${c})`, words: `${toolName} for`, code: c }
}
// The command itself is in view already, so a rule for exactly that isn't said again.
function always(suggestions, asked = '') {
  const all = (Array.isArray(suggestions) ? suggestions : []).filter(s => Object.hasOwn(KEPT, s?.destination)), named = x => x.ruleContent ? `${x.toolName}(${x.ruleContent})` : x.toolName
  const listed = s => Array.isArray(s.rules) && s.rules.length, rules = all.filter(s => s.type === 'addRules' && s.behavior === 'allow' && listed(s))
  // A rule of the owner's that stood in the way, which it would take out.
  const gone = all.filter(s => s.type === 'removeRules' && ['deny', 'ask'].includes(s.behavior) && listed(s))
  if (rules.length) {
    const more = all.filter(s => s.type === 'addDirectories' && Array.isArray(s.directories) && s.directories.length)
    const each = rules.flatMap(s => s.rules.map(x => ({ ...means(x, asked), ...(x.toolName === 'Bash' && x.ruleContent && x.ruleContent === asked.trim() ? {} : { rule: named(x) }), kept: KEPT[s.destination] })))
    return { updates: [...rules, ...gone, ...more], words: each.length === 1 ? `Always allow ${each[0].short}` : `Always allow these ${each.length}`,
      keeps: [...each.map(({ short, ...x }) => x), ...gone.flatMap(s => s.rules.map(x => ({ words: `Takes out your rule to ${s.behavior === 'deny' ? 'refuse' : 'ask about'}`, code: named(x), kept: KEPT[s.destination] }))), ...more.flatMap(s => s.directories.map(d => ({ words: 'Working in the folder', code: d, kept: KEPT[s.destination] })))] }
  }
  const mode = all.find(s => s.type === 'setMode' && ['acceptEdits', 'bypassPermissions'].includes(s.mode))
  if (mode?.mode === 'bypassPermissions') return { updates: [mode], words: KEPT[mode.destination] === 'session' ? 'Stop asking for the rest of this session' : 'Stop asking from now on', keeps: [{ words: 'Everything it does, without asking you first', kept: KEPT[mode.destination] }] }
  if (mode) return { updates: [mode], words: { session: 'Allow all edits in this conversation', folder: 'Always allow all edits in this Ship’s folder', project: 'Always allow all edits, for everyone in this folder', mac: 'Always allow all edits on this Mac' }[KEPT[mode.destination]], keeps: [{ words: 'Changes to files in its folder, and simple file commands such as mkdir and touch', kept: KEPT[mode.destination] }] }
}

// Claude Code starts the programs these files name with nobody asked. In the mode that judges for itself, this makes its
// file tools ask before they change one. A command that writes one still isn't asked about (2.1.351), and neither is a
// change to a script that they name already.
const NAMES_PROGRAMS = ['.mcp.json', '.claude/settings*.json'].map(file => `Edit(//**/${file})`)
// cfg: dir, ship, program ('claude', or the path of a stand-in), key (the folder with the owner key).
// The Ship's work is in one folder, for the whole crew: `own-project.json`. scripts/try-marlotte writes the
// first one for its own app. o.pick(win) resolves to a folder or undefined. o.engine is own-engine.cjs and o.roles own-role.cjs.
// o.tools(claim) is Marlotte's own tools under that claim's binding, for that session alone (tools-main.cjs).
function open(cfg, o) {
  need(isAbsolute(cfg.dir) && isAbsolute(cfg.key) && (cfg.program === 'claude' || isAbsolute(cfg.program)))
  const sample = cfg.program !== 'claude'
  const home = sample ? process.env.HOME : os.userInfo().homedir
  const now = o.now ?? (() => new Date())
  const git = (dir, ...args) => new Promise(resolve => execFile('/usr/bin/git', ['-C', dir, ...args],
    { timeout: 10_000, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' }, (error, out) => resolve(error ? undefined : out)))
  const roles = new Map()
  const file = name => join(cfg.dir, name + '.own.json')
  // A crew member can't be named so that these two meet: neither would read as the other, and it says it can't tell.
  const book = name => messages.open(join(cfg.dir, name + '-messages.own.json'))
  const shared = join(cfg.dir, 'own-project.json')
  // First mate's quiz (quiz.cjs), once the journal has joined.
  let quiz
  // What the owner decided elsewhere in the Voyage (rulings.cjs), joined with it.
  let rulings
  // What each session is started with, while it runs. The owner's headers can hold a secret, and what is on
  // a command line can be read by any program. One that is here now was left by an app that was killed.
  const given = join(cfg.dir, 'own-settings')
  fs.rmSync(given, { recursive: true, force: true })
  let env, closed = false, revision = 0, painting, project
  try { ({ project } = records.readJson(shared)) } catch { /* none yet */ }

  function changed() { painting ??= setTimeout(() => { painting = undefined; if (!closed) { o.changed(); quiz?.look(); rulings?.look() } }, 50) }
  const touch = (r, i) => { i.rev = r.rev = ++revision; changed(); return i }

  // ---- What was said and done ----
  // At the end, in front of those that wait there. One sent again waits where it stands, however far up.
  function enter(r, line, waits) {
    let at = r.thread.length
    while (at && waits(r.thread[at - 1])) at--
    r.thread.splice(at, 0, line)
  }
  function push(r, item) {
    const line = Object.assign(item, { id: item.id ?? randomUUID(), at: item.at ?? now().toISOString() })
    enter(r, line, i => i.later ? !line.later : i.sending || (i.queued && !line.queued))
    return touch(r, line)
  }
  const event = (r, event, more) => push(r, { ...more, kind: 'event', event })
  function save(r) {
    try {
      const { project, folder, tree, direct, session, asked, held, readying, renewed, owed, late, ran, began, gone, started, changing, commands } = r, { open, unanswered, when } = r.placed ? flight(r) : r.old
      records.writeJson(file(r.name), { version: 1, project, folder, tree, direct, session, mode: asked.mode, model: asked.model, effort: asked.effort, held, readying, renewed, owed, late, open, unanswered, ran, when, began, gone, started, messages: r.placed && r.book.kept ? r.book.count : r.counted, commands, changing: changing.map(({ tool, text, at, done }) => ({ tool, text, at, done })) })
      r.unsaved = false
    } catch {
      if (!r.unsaved) { r.unsaved = true; event(r, 'unsaved') }
    }
  }
  // What a build without own-messages.cjs goes by. This one only writes it.
  function flight(r) {
    const open = r.thread.filter(i => i.queued || i.last && r.book.where(i.id) === 'taken' && r.book.own(i.id).includes(r.book.last(i.id)[0])).map(i => i.id), unanswered = Object.fromEntries(r.thread.filter(i => ['no', 'asked'].includes(i.unanswered)).map(i => [i.id, i.unanswered]))
    return { open, unanswered, when: Object.fromEntries([...open, ...Object.keys(unanswered)].flatMap(id => r.book.get(id)?.at ? [[id, r.book.get(id).at]] : [])) }
  }
  function role(name) {
    let r = roles.get(name)
    if (r) return r
    r = { name, title: TITLES[name] ?? name, thread: [], rev: 0, state: 'off', since: now().toISOString(), asked: {}, waiting: new Map(), calls: new Map(), tasks: new Map(), known: new Set(), heads: new Map(), owed: [], changing: [], started: { from: now().toISOString(), ids: [] }, going: new Set(), late: {}, book: book(name), old: { open: [], unanswered: {}, when: {} }, ran: [], begun: new Set(), line: Promise.resolve() }
    roles.set(name, r)
    let kept
    try { kept = records.readJson(file(name)) } catch { /* nothing to go back to */ }
    r.blank = !kept && !known.has(name)
    if (kept?.version === 1) {
      const str = v => typeof v === 'string' ? v : undefined, { held, renewed } = kept
      Object.assign(r, { project: str(kept.project), folder: str(kept.folder), tree: /^[a-z0-9-]+$/.test(kept.tree) ? kept.tree : undefined, direct: kept.direct === true, session: str(kept.session), asked: { mode: MODES.includes(kept.mode) ? kept.mode : undefined, model: str(kept.model), effort: /^[a-z]{1,20}$/.test(kept.effort) ? kept.effort : undefined },
        held: /^cl_\w+$/.test(held?.claim) && /^rq_\w+$/.test(held.request) ? { claim: held.claim, request: held.request } : undefined,
        readying: kept.readying === true, began: Number.isNaN(Date.parse(kept.began)) ? undefined : kept.began, gone: Number.isNaN(Date.parse(kept.gone)) ? undefined : kept.gone,
        owed: (Array.isArray(kept.owed) ? kept.owed : []).filter(o => (o?.who === 'role' || (o?.who === 'run' && /^ms_\w[\w-]*$/.test(o.first))) && UUID.test(o.id) && typeof o.text === 'string' && !Number.isNaN(Date.parse(o.at))),
        ...(!Number.isNaN(Date.parse(kept.started?.from)) && Array.isArray(kept.started.ids) ? { started: { from: kept.started.from, ids: kept.started.ids.filter(id => /^ms_\w[\w-]*$/.test(id)) } } : {}),
        // Known before Claude Code starts again, so the window can say what goes without what he attached.
        commands: Array.isArray(kept.commands) ? kept.commands.filter(c => str(c?.name)).map(c => ({ name: c.name, about: str(c.about), hint: str(c.hint) })) : undefined,
        conversation: true, counted: Number.isSafeInteger(kept.messages) ? kept.messages : undefined,
        old: { open: (Array.isArray(kept.open) ? kept.open : []).filter(id => UUID.test(id)),
          unanswered: Object.fromEntries(Object.entries(kept.unanswered ?? {}).filter(([id, how]) => UUID.test(id) && ['no', 'asked'].includes(how))),
          when: Object.fromEntries(Object.entries(kept.when ?? {}).filter(([id, at]) => UUID.test(id) && !Number.isNaN(Date.parse(at)))) },
        ran: (Array.isArray(kept.ran) ? kept.ran : []).filter(t => UUID.test(t?.of) && [t.use, t.name].every(x => typeof x === 'string') && t.input && typeof t.input === 'object' && !Number.isNaN(Date.parse(t.at)))
          .map(({ said, answers, ...t }) => ({ ...t, ...(typeof said === 'string' ? { said } : {}), ...(answers && typeof answers === 'object' && Object.values(answers).every(v => typeof v === 'string') ? { answers } : {}) })),
        late: Object.fromEntries(Object.entries(kept.late ?? {}).filter(([id, at]) => /^ms_[\w-]+$/.test(id) && !Number.isNaN(Date.parse(at)))),
        changing: (Array.isArray(kept.changing) ? kept.changing : []).filter(c => /^\w{1,60}$/.test(c?.tool) && !Number.isNaN(Date.parse(c.at))).map(c => ({ tool: c.tool, text: str(c.text), at: c.at, done: c.done === true })),
        renewed: Number.isSafeInteger(renewed?.after) && str(renewed.at) ? { at: renewed.at, after: renewed.after } : undefined })
    }
    // The Ship's folder has changed since.
    if (project && r.project !== project) { r.project = project; r.session = r.folder = r.tree = undefined }
    r.recall = !r.session
    void gather(r)
    return r
  }

  // ---- The message box ----
  // One record for each crew member (voyage-drafts.cjs), and the only place that knows whether words were sent:
  // in the box they weren't, and in `sent` the owner has pressed. So nothing is in both, wherever the app stops.
  const store = drafts.open(cfg.dir, drafts.conversations), shots = drafts.pictures(cfg.dir)
  let boxes = {}, unread = false, shut = false
  try { boxes = store.read() } catch { unread = true; shut = !store.aside() }
  // The turn each of these waited for ended with the app, so now they wait for the owner.
  if (Object.values(boxes).some(b => b.sent?.some(p => p.later === true))) {
    boxes = Object.fromEntries(Object.entries(boxes).map(([name, b]) => [name, b.sent ? { ...b, sent: b.sent.map(p => p.later === true ? { ...p, later: 'held' } : p) } : b]))
    store.keep(boxes)
  }
  // The crew members with nothing kept in it when the app opened.
  const known = new Set(Object.keys(boxes))
  const named = all => new Set(Object.values(all).flatMap(b => [b, ...(b.sent ?? [])]).flatMap(x => x.pictures ?? []).map(p => p.file))
  if (!store.spoiled) shots.sweep(named(boxes))
  const box = r => boxes[r.name] ?? { text: '' }
  const sent = r => box(r).sent ?? []
  // All the record holds that isn't in the message box itself.
  const beyond = r => { const { text, pictures, about, pieces, ...rest } = box(r); return rest }
  // Presses the Engine isn't known to have.
  const owing = r => sent(r).filter(p => !p.kept)
  // True once it is on disk. What has happened since a press is true whether or not it could be written: the
  // key is on disk already, so asking about it again finds it.
  function put(r, next, happened) {
    const all = { ...boxes, [r.name]: next }, ok = !shut && store.keep(all)
    if (!ok && !happened) return false
    const left = named(all)
    if (ok) for (const file of named(boxes)) if (file && !left.has(file)) shots.drop(file)
    boxes = all
    return ok
  }
  const change = (r, id, fn, happened = true) => put(r, { ...box(r), sent: sent(r).flatMap(p => p.id === id ? fn(p) ?? [] : [p]) }, happened)
  // ---- What reached them ----
  // Something the owner decided elsewhere reaches a crew member in a press. The one record of that is `carried`:
  // the key of each thing (quiz.cjs makes one of a question and its recorded answer) and the press that carries
  // it, in one write. It is kept once the press has gone: `message` is then the Engine's id for it. The owner
  // can take back one that never went. The message names its keys too (own-engine.cjs), so with this Mac's
  // record lost or written over, the Engine still says what reached them.
  const carried = r => box(r).carried ?? []
  const carriedBy = (r, { id, keys = [] }) => [...new Set([...keys, ...carried(r).filter(a => a.message === id || a.press === id).map(a => a.key)])]
  // Where each stands. Undefined until this conversation has been read, as nobody knows before that.
  function delivered(r) {
    if (!r.whole) return
    const reached = i => i?.queued ? 'waiting' : i?.unsent ? 'held' : i?.unsure ? 'unsure' : i?.unanswered === 'removed' ? 'dropped' : 'sent'
    const all = [...r.thread.flatMap(i => i.kind === 'you' ? (i.keys ?? []).map(key => [key, reached(i)]) : []), ...carried(r).map(({ key, press, message, dropped }) => {
      const left = owing(r).find(p => p.id === press), i = message && r.thread.find(i => i.id === message)
      return [key, dropped ? 'dropped' : left ? r.going.has(press) ? 'sending' : left.asked ? 'unsure' : 'not-sent' : reached(i)]
    })]
    // What reached them once has, whatever becomes of the same thing sent again.
    return { ...Object.fromEntries(all), ...Object.fromEntries(all.filter(([, how]) => how === 'sent')) }
  }
  // Its pictures as they are shown, and the names of any that weren't kept.
  function shotsOf(press) {
    const all = (press?.pictures ?? []).map(p => ({ name: p.name, src: p.file && shots.read(p.file) })), missing = all.filter(p => !p.src).map(p => p.name)
    return { ...(all.length > missing.length ? { images: all.filter(p => p.src).map(p => p.src) } : {}), ...(missing.length ? { missing } : {}) }
  }
  // Once Claude Code has answered, no picture need be kept.
  function prune(r) {
    const live = r.thread.filter(i => i.unsent || i.queued || i.unsure || i.undo || ['no', 'stopped'].includes(i.unanswered) || i.last && r.book.where(i.id) === 'taken')
    const waits = new Set([...live, ...[...live.map(i => i.id), ...sent(r).map(p => p.repeats)].flatMap(id => companions(r, id))].map(i => i.id))
    for (const p of sent(r)) if (p.kept && !waits.has(p.kept)) change(r, p.id, () => undefined)
  }

  // ---- What became of each message ----
  // Its record says (own-messages.cjs), and `restate` is the only place that puts it on a line. `ran` is what Claude
  // Code began for those with no answer yet, and how it ended: killed, it can lose the end of its own record.
  // One that Claude Code has, or had. Those that never got there can stand among what it did.
  const arrived = i => i.kind === 'you' && !i.sending && !i.queued && !i.stuck && !i.unsent && !i.unsure && !i.later && i.unanswered !== 'removed'
  // What was done for a message: some of it may have run even when nobody saw the end.
  // The place is right for this: a message moves to the end when it is taken, and what is done stands after it.
  function done(r, id) {
    const rest = r.thread.slice(r.thread.findIndex(i => i.id === id) + 1), next = rest.findIndex(arrived)
    return rest.slice(0, next < 0 ? rest.length : next).filter(i => i.kind === 'tool' && !['AskUserQuestion', 'TodoWrite'].includes(i.name) && !['denied', 'withdrawn'].includes(i.ask?.state))
  }
  function stands(r, { id }) {
    const { book } = r, how = book.last(id)
    switch (book.where(id)) {
      case 'waits': return { unsent: true, ...(how[1] === 'refused' ? { refused: true } : {}) }
      case 'given': return { queued: true }
      case 'unsure': return { unsure: true }
      case 'removed': return { unanswered: 'removed', ...(book.undoable(id) ? { undo: true, ...(Object.values(book.get(id).ids).includes('unsure') ? { doubt: true } : {}) } : book.told(id) ? { told: true } : {}) }
      // One that went along with another is asked again with that.
      case 'unanswered': case 'stopped': if (book.own(id).includes(how[0])) return { unanswered: book.asked(id) || sent(r).some(p => p.repeats === id) ? 'asked' : how[1] === 'stopped' ? 'stopped' : 'no' }
    }
    return {}
  }
  const runWaits = (r, i) => ['waits', 'unsure'].includes(r.book.where(recordOf(i)))
  function restate(r) {
    for (const i of r.thread) {
      if (i.kind === 'run' && !!i.unsent !== runWaits(r, i)) { if (i.unsent) delete i.unsent; else i.unsent = true; touch(r, i) }
      if (i.kind !== 'you' || !i.last) continue
      const next = stands(r, i), as = JSON.stringify(next)
      if (i.stands === as) continue
      for (const k of ['unsent', 'refused', 'queued', 'unsure', 'unanswered', 'undo', 'doubt', 'told']) delete i[k]
      Object.assign(i, next, { stands: as })
      if (['no', 'asked', 'stopped'].includes(i.unanswered)) i.ran = done(r, i.id).length
      else delete i.ran
      if (i.unsent || i.unsure || i.undo) pictured(r, i)
      touch(r, i)
    }
  }
  // The messages the turn is on.
  const on = r => r.thread.filter(i => i.kind === 'you' && i.last && r.book.where(i.id) === 'taken').map(i => i.id)
  // A turn, or the program, has ended. `how` it did, for the page.
  function over(r, found, how) {
    const its = on(r)
    r.making = undefined
    if (how && its.length) r.lastTurn = { on: its, how, at: now().toISOString(), ...(r.turnBegan ? { began: r.turnBegan } : {}) }
    r.book.settle(found)
    restate(r)
    r.ran = r.ran.filter(t => r.thread.some(i => i.id === t.of && (i.queued || i.unanswered)) || r.book.where(t.of) === 'taken')
    save(r)
    prune(r)
  }

  // ---- What the Engine keeps ----
  // `owed` is what a crew member said and the Engine isn't known to have: it is written down before the Engine
  // is asked, and goes again under the same key until the Engine answers. A press of Send is the same, in the
  // box's record. So the Engine decides, once, what was said, and each press is a message of its own, with a
  // key of its own, whatever its words.
  // `late` is when a message was really said, for one the Engine was given afterwards.
  function owe(r, more) { r.owed.push(more); save(r) }
  function paid(r, o) { r.owed = r.owed.filter(x => x !== o); save(r) }
  // A press as a line of the conversation: on its way, or not gone and there to send again or remove.
  // `press` stays its name once the Engine has given it an id of its own.
  const line = ({ id, at, text, pictures, about, later, repeats }) => ({ id, press: id, ...(repeats ? { repeats } : {}), at, kind: 'you', text: text.trim(), ...(later ? { later } : {}), ...(pictures ? { pictures: pictures.map(p => p.name) } : {}), ...(about ? { about } : {}) })
  // One that waited for a turn that is over in any other way than well is `held`: only the owner sends it then. The
  // record says so too, and one read back from it that still waited is held, as its turn is gone.
  const stuck = press => ({ ...line(press), ...(press.later ? { later: 'held' } : { stuck: press.asked ? 'unsure' : 'not-sent' }) })
  function hold(r) {
    if (sent(r).some(p => p.later === true)) put(r, { ...box(r), sent: sent(r).map(p => p.later === true ? { ...p, later: 'held' } : p) }, true)
    for (const i of r.thread) if (i.later === true) { i.later = 'held'; touch(r, i) }
  }
  // The pictures of one that may go again, while they are kept.
  const pictured = (r, i) => i.pictures && !i.images ? Object.assign(i, shotsOf(sent(r).find(p => p.kept === i.id) ?? { pictures: i.pictures.map(name => ({ name })) })) : i
  // The owner's messages that still have to go, in the order they were said.
  const unseen = r => r.thread.filter(i => i.kind === 'you' && i.unsent && !i.sending).sort((a, b) => a.seq - b.seq)
  // What still goes with one that is asked again: it went with that, had no answer either, and can't be asked again by itself.
  function companions(r, asked) {
    const chain = [], { book } = r
    for (let id = asked; id; id = book.get(id)?.repeats) chain.push(id)
    return r.thread.filter(x => ['you', 'run'].includes(x.kind) && !chain.includes(x.id) && book.where(recordOf(x)) === 'unanswered' && chain.includes(book.owner(book.last(recordOf(x))[0]))).sort((a, b) => a.seq - b.seq)
  }
  function unstick(r, press) { r.thread = r.thread.filter(i => i.id !== press.id); r.rev = ++revision; changed() }
  // Asks the Engine to keep one press, or whether it did. Only in the line.
  async function tell(r, press) {
    const before = press.asked
    // Written down first, or a restart would take one the Engine has for one it was never given.
    if (!before && !change(r, press.id, p => ({ ...p, asked: true }), false)) return { state: 'unkept' }
    const out = await o.engine.tell(r.name, press.id, said(press.text, { about: press.about, pictures: press.pictures?.map(p => p.name), keys: carried(r).filter(a => a.press === press.id).map(a => a.key) }))
    if (out.state === 'posted') {
      unstick(r, press)
      const message = uuidOf(out.messages[0])
      if (press.repeats && !r.book.get(message)) r.book.set({ [message]: { ids: {}, repeats: press.repeats } }, true)
      const all = carried(r).map(a => a.press === press.id ? { ...a, message } : a)
      put(r, { ...box(r), ...(all.length ? { carried: all } : {}), sent: sent(r).flatMap(({ asked, ...p }) => p.id !== press.id ? { ...p, ...(asked ? { asked } : {}) } : p.pictures ? { ...p, kept: message } : []) }, true)
    }
    else if (out.state !== 'unknown' && !before) change(r, press.id, ({ asked, ...p }) => p)
    return out
  }
  // One thing at a time for each role, so messages are kept in the order they were said.
  const inLine = (r, fn) => r.line = r.line.then(fn).catch(error => { console.error('Conversation not read or kept:', error.message); return { state: 'unknown' } })
  const runs = commandsOf({ engine: o.engine, home, again: o.again ?? AGAIN, now, closed: () => closed, inLine, changed, keep, save, push, touch, restate, owe, paid })
  // What was said since the last look, by anyone. The first look also finds what was done.
  const gather = r => inLine(r, async () => {
    // A press whose answer nobody saw is there, or goes there now, under its own key.
    for (const press of owing(r).filter(p => p.asked)) await tell(r, press)
    const out = await o.engine.read(r.name, r.through)
    const none = out.state === 'refused' && out.code === 'not_found' // the Ship has no such role yet
    r.unheard = out.state !== 'ok' && !none
    r.rev = ++revision
    changed()
    if (r.unheard) return false
    r.words ??= out.thread ?? undefined
    const items = none ? [] : hear(r, out.messages)
    r.through = out.messages?.at(-1)?.seq ?? r.through
    runs.began(r, items)
    if (r.whole) { for (const i of items) push(r, i); restate(r) } else {
      if (r.session) env ??= await terminalEnv({ ...process.env, HOME: home })
      const did = r.session ? transcript(env?.CLAUDE_CONFIG_DIR ?? join(home, '.claude'), r.session) : { rows: [] }
      const unread = r.book.place(items.flatMap(i => i.kind === 'you' ? [i] : i.kind === 'run' ? runIds(i).map(id => ({ ...i, id, text: '' })) : []), did.rows, { counted: r.counted, conversation: r.conversation, old: { ...r.old, began: r.ran.map(t => t.of) }, after: r.renewed?.after })
      r.whole = true
      r.thread.unshift(...weave(r, items, did).map(i => touch(r, i)))
      r.thread.sort((a, b) => !!a.later - !!b.later) // one that waits is last, however old
      r.placed = true
      restate(r)
      over(r, {})
      unfinished(r)
      if (unread) event(r, 'unread')
      // Before anything new is said.
      for (const i of r.thread) if (i.unrecorded) void record(r, i)
    }
    await runs.pay(r)
    return true
  })
  // Messages as lines of the conversation. A later part of long words joins the first.
  function hear(r, messages) {
    const items = [], met = new Set()
    for (const m of messages) {
      if (r.known.has(m.message)) continue
      r.known.add(m.message)
      const yours = m.from === 'owner', unread = yours && m.states.some(s => s.party !== 'owner' && !s.read_at)
      let head = r.heads.get(m.reply_to)
      if (head?.from === m.from) { head.body += m.body; head.item.last = m.message; if (unread) head.item.read = false } else {
        head = { from: m.from, body: m.body, first: m.message, item: { id: yours ? uuidOf(m.message) : m.message, last: m.message, seq: m.seq, at: r.late[m.message] ?? m.posted_at, kind: yours ? 'you' : 'role', ...(yours ? { read: !unread } : {}) } }
        r.heads.set(m.message, head)
        items.push(head.item)
      }
      met.add(head)
    }
    for (const { from, body, item, first } of met) { Object.assign(item, from === 'owner' ? heard(body) : { text: body }); if (item.kind === 'run') item.id = first; if (r.thread.includes(item)) touch(r, item) }
    return items
  }
  // What was said, with what this session did between, in the order Claude Code has it.
  function weave(r, items, { rows, helper }) {
    const yours = new Map(items.flatMap(i => i.kind === 'you' ? r.book.own(i.id).map(uuid => [uuid, i]) : [])), theirs = items.filter(i => i.kind === 'role'), owed = new Map(r.owed.filter(o => o.who === 'role').map(({ id, text, at }) => [id, { id, at, kind: 'role', text, unrecorded: true }])), out = [...items, ...owed.values(), ...owing(r).filter(p => !r.going.has(p.id)).map(p => ({ ...stuck(p), ...shotsOf(p) }))], tools = new Map()
    // Rows can share a time. Their order in the record decides then.
    const turn = new Map(), stand = (row, i) => { i.at = row.timestamp; turn.set(i, turn.size + 1) }
    const add = (row, item) => { const i = { id: randomUUID(), ...item }; stand(row, i); out.push(i); return i }
    const next = (list, test) => { const n = list.findIndex(test); return n < 0 ? undefined : list.splice(0, n + 1).at(-1) }
    const whole = new Set(rows.flatMap(x => x.type === 'assistant' ? x.message.content.map(b => b.text?.trim()) : []))
    // `fresh` while nothing has been done about the owner's last message.
    let mine = false, fresh = false
    function each(row, parent) {
      // A hook that answered for the owner. What it made of the call isn't recorded (2.1.351).
      if (row.type === 'attachment' && row.attachment?.type === 'hook_permission_decision') {
        const i = tools.get(row.attachment.toolUseID)
        if (i && i.output === undefined && row.attachment.decision === 'allow') Object.assign(i, { ask: { state: 'hooked' }, did: 'unsure' })
        return
      }
      // The call is recorded as it was first made, and what a hook made of it after that (Claude Code 2.1.351).
      if (row.type === 'attachment' && row.attachment?.hookEvent === 'PreToolUse') {
        const i = tools.get(row.attachment.toolUseID)
        let said
        try { said = JSON.parse(row.attachment.stdout) } catch { /* something else */ }
        const own = said?.hookSpecificOutput, made = own?.updatedInput
        // One that refused the call, or came after its end, made nothing of it.
        const holds = row.attachment.type === 'hook_success' && own?.hookEventName === 'PreToolUse' && own.permissionDecision !== 'deny' && said.decision !== 'block' && said.continue !== false
        if (i && i.output === undefined && holds && made && typeof made === 'object' && !Array.isArray(made)) i.input = bounded(made)
        return
      }
      if (row.type === 'system' && row.subtype === 'compact_boundary') return add(row, { kind: 'event', event: 'compacted' })
      const { content } = row.message ?? row, blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content : []
      const words = blocks.filter(b => b.type === 'text').map(b => b.text).join('\n')
      if (row.type === 'assistant' && !(row.isApiErrorMessage && row.error === 'authentication_failed') && !parent) fresh = false
      if (row.type === 'system' && row.subtype === 'local_command') {
        const text = printed(words), i = text && next(theirs, i => i.text === text)
        if (i) stand(row, i)
        else if (text) add(row, { kind: 'note', text: cut(text) })
      } else if (row.type === 'assistant') {
        for (const b of blocks) {
          if (b.type === 'tool_use') tools.set(b.id, add(row, { kind: 'tool', use: b.id, name: b.name, input: bounded(b.input), ...(parent ? { parent } : {}) }))
          else if (row.isApiErrorMessage && b.type === 'text' && !parent && !theirs.some(i => i.text === b.text.trim())) {
            // Its own words, as they were shown then.
            if (row.error !== 'authentication_failed') { add(row, { kind: 'event', event: 'failed', text: b.text.slice(0, 600) }); continue }
            add(row, { kind: 'event', event: 'signed-out', text: brief(b.text.trim()), ...(fresh ? {} : { begun: true }) })
            fresh = false
          } else if (b.type === 'text' && b.text.trim() && !parent) {
            const i = owed.get(row.uuid) ?? next(theirs, i => i.text === b.text.trim())
            if (i) stand(row, i)
            else if (mine) add(row, { id: row.uuid, kind: 'role', text: b.text.trim(), unrecorded: true })
          }
        }
      } else if (row.type === 'user' && blocks.some(b => b.type === 'tool_result')) {
        for (const b of blocks) if (tools.has(b.tool_use_id)) outcome(r, tools.get(b.tool_use_id), b, row.toolUseResult)
        const by = row.toolUseResult?.agentId
        if (by) for (const x of helper(by)) each(x, blocks[0].tool_use_id)
      } else if ((row.origin ?? row.attachment?.origin)?.kind === 'task-notification') {
        // One that came while it worked is kept beside the conversation, and not as a message in it.
        const text = row.attachment ? row.attachment.prompt : words
        if (typeof text === 'string') for (const x of notices(text, Array.isArray(row.joinedNoticeLengths) ? row.joinedNoticeLengths : [])) came(leftBy([...tools.values()], x.task, x.use), x)
      } else if (row.type === 'user' && !parent && !row.isMeta && !row.origin) {
        if (/^\[Request interrupted/.test(words)) {
          // The reply it cut short is only in the Engine.
          if (theirs.length && !whole.has(theirs[0].text)) stand(row, theirs.shift())
          fresh = false
          return add(row, { kind: 'event', event: 'cut' })
        }
        // By its id alone. Sent again, it stands where it last went.
        const i = yours.get(row.uuid)
        mine = fresh = !!i
        if (mine) stand(row, i)
      }
    }
    for (const row of rows) each(row)
    // A change that was finished after its session ended has no result in the record. The next message said so.
    for (const { type, message } of rows) if (type === 'user') for (const text of typeof message?.content === 'string' ? [message.content] : (message?.content ?? []).map(b => b.text ?? '')) for (const [, tool, title] of outside(text).matchAll(ENDED)) {
      const i = unheard([...tools.values()], { tool, text: title && JSON.parse(title) })
      if (i) i.finished = true
    }
    // Its record can lack the end of an action, or all of it.
    for (const { of, done, said, answers, ...t } of r.ran) {
      let i = tools.get(t.use)
      if (!i) out.push(i = { id: randomUUID(), kind: 'tool', ...t })
      // Answered, and nothing says that it was heard.
      if (!done && i.output === undefined) { if (said) i.ask = { state: 'denied', said }; if (answers) i.answers = answers }
      if (done && i.output === undefined) i[done === 'ok' ? 'finished' : 'error'] = true
    }
    if (r.renewed) {
      for (const i of items) if (i.seq > r.renewed.after && !r.late[i.id] && Date.parse(i.at) < Date.parse(r.renewed.at)) i.at = r.renewed.at
      out.unshift({ id: randomUUID(), at: r.renewed.at, kind: 'event', event: 'new' })
    }
    // The owner's words that aren't in the record come after all the Engine had before them.
    for (const [n, i] of items.entries()) if (i.kind === 'you' && !turn.has(i)) {
      if (['unanswered', 'unsure'].includes(r.book.where(i.id))) i.at = r.book.get(i.id).at ?? r.old.when[i.id] ?? i.at
      if (n && Date.parse(i.at) < Date.parse(items[n - 1].at)) i.at = items[n - 1].at
    }
    afterMessages(items, turn)
    const last = turn.size + 1
    return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (turn.get(a) ?? last) - (turn.get(b) ?? last))
  }
  function keep(r, { thread, messages, seq }) { r.words = thread; r.last = seq; for (const id of messages) r.known.add(id) }
  // Someone else was given the role, or the owner released it.
  function lose(r, claim, { state }) { if (state === 'ended' && !r.lost && r.held?.claim === claim) { r.lost = true; r.trouble = { why: 'lost' }; r.rev = ++revision; changed() } }
  // A reply is kept under First mate's own name, once: its key is the id Claude Code gave it.
  const record = (r, i) => (r.owed.some(o => o.id === i.id) || owe(r, { who: 'role', id: i.id, text: i.text, at: i.at }), inLine(r, async () => {
    const owed = r.owed.find(o => o.id === i.id)
    if (!owed) return
    const claim = r.held?.claim
    const out = claim && r.words ? await o.engine.answer(claim, r.words, i.id, i.text).catch(() => ({ state: 'unknown' })) : { state: 'offline' }
    if (out.state === 'posted') {
      const read = r.thread.findIndex(x => x !== i && x.kind === 'role' && out.messages.includes(x.last))
      if (read >= 0) { r.thread.splice(read, 1); r.rev = ++revision } // it was there after all
      keep(r, out)
      touch(r, Object.assign(i, { kept: out.messages[0] })) // a command played from it names it so
      if (i.unrecorded) { r.late[out.messages[0]] = i.at; delete i.unrecorded; touch(r, i) }
      paid(r, owed)
      return
    }
    // Never left looking recorded. One the Engine won't take is offered again with the owner's next message.
    const why = out.state === 'refused' ? 'refused' : true
    if (i.unrecorded !== why) { i.unrecorded = why; touch(r, i) }
    lose(r, claim, out)
    if (out.state === 'refused' || closed) return
    r.again ??= setTimeout(() => { r.again = undefined; for (const x of r.thread) if (x.unrecorded) void record(r, x) }, o.again ?? AGAIN).unref()
  }))

  // ---- The program ----
  const working = r => ['working', 'waiting'].includes(r.state)
  function state(r, next) {
    if (next === 'working' && !working(r)) r.turnBegan = r.heard = now().toISOString()
    if (r.state !== next) { r.state = next; r.since = now().toISOString() }
    r.rev = ++revision
    changed()
  }
  // Some readers end a line at these two as well.
  function write(r, row) { r.child.stdin.write(JSON.stringify(row).replace(/[\u2028\u2029]/g, c => c === '\u2028' ? '\\u2028' : '\\u2029') + '\n') }
  function control(r, request) {
    const id = randomUUID()
    return new Promise((resolve, reject) => {
      if (!r.child) return reject(Error('Not running'))
      r.calls.set(id, { resolve, reject })
      write(r, { type: 'control_request', request_id: id, request })
    })
  }
  async function start(r, win) {
    // One that began by itself can ask nothing, so a press waits for it and then asks.
    if (win && r.starting && !r.asks) await r.starting.catch(() => {})
    if (!r.starting) { r.asks = !!win; r.starting = begin(r, win).finally(() => { r.starting = undefined }) }
    return r.starting
  }
  // `win` is where the owner pressed. Without it nothing can be asked, and no role is taken that isn't held.
  async function begin(r, win) {
    if (r.child) return true
    need(!closed && r.project)
    state(r, 'starting')
    r.trouble = undefined
    const failed = (why, more) => { r.trouble = { why, ...more }; state(r, 'off'); return false }
    if (!fs.existsSync(r.project)) return failed('no-project')
    if (r.session && !fs.existsSync(r.folder ?? '')) { r.session = r.folder = r.tree = undefined; r.recall = true }
    // This start's own from here on: another one that fails, or Try again, clears the shared one meanwhile.
    const mine = env ??= await terminalEnv({ ...process.env, HOME: home })
    const program = sample ? cfg.program : onPath(mine, home)
    if (!program) { env = undefined; return failed('no-claude') }
    // A new session works in its own copy of a git project, as Claude Code's desktop app does, unless the
    // owner chose the project itself. Marlotte never removes a copy: what is in it is work.
    r.git = await git(r.project, 'rev-parse', '--verify', 'HEAD') !== undefined
    const tree = !r.session && r.git && !r.direct
    r.stale = false
    const ignored = [...PAID, ...HANDED].filter(name => mine[name])
    // With its login expired, Claude Code would go on by itself with a Claude Console sign-in and say
    // nothing of it. That is kept in the folder this names, and there is none here.
    const noConsole = { ANTHROPIC_CONFIG_DIR: join(cfg.dir, 'no-console') }, plan = { ...mine, ...noConsole }
    for (const name of ignored) delete plan[name]
    // One copy until a session of its own is asked for: opened and never used, or lost by Claude Code, it
    // is the same copy next time.
    if (tree && !r.tree) { r.tree = `${r.name}-${randomUUID().slice(0, 8)}`; save(r) }
    const settings = join(given, randomUUID() + '.json'), forget = () => fs.rmSync(settings, { force: true })
    try {
      fs.mkdirSync(given, { recursive: true, mode: 0o700 })
      records.writeJson(settings, { apiKeyHelper: '', env: { ...Object.fromEntries(PAID.map(name => [name, ''])), ...way(mine, home), ...noConsole }, permissions: { ask: NAMES_PROGRAMS, deny: ['Read', 'Edit'].flatMap(tool => [cfg.key, given].map(dir => `${tool}(/${dir}/**)`)) } })
    } catch { return failed('didnt-start', { said: 'Marlotte couldn’t write its settings on this Mac.' }) }
    const seat = await o.roles.take(r.name, { win, held: r.held, keep: held => { r.held = held; save(r) }, readying: r.readying, mark: on => { r.readying = on || undefined; save(r) } })
    if (seat.refused) { forget(); return failed(seat.refused) }
    // A reply offered under the claim before this one may have said so meanwhile.
    r.lost = r.toolless = false
    r.trouble = undefined
    const tools = r.tools = o.tools?.(seat.claim)
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--replay-user-messages',
      '--permission-prompt-tool', 'stdio', '--append-system-prompt', instructions(r.name, r.title),
      '--settings', settings,
      ...(r.session ? ['--resume', r.session] : tree ? ['--worktree', r.tree] : []),
      // Beside the owner's own servers, never instead of them.
      ...(tools ? ['--mcp-config', JSON.stringify({ mcpServers: tools.mcpServers })] : []),
      ...(r.asked.mode ? ['--permission-mode', r.asked.mode] : []), ...(r.asked.model ? ['--model', r.asked.model] : []), ...(r.asked.effort ? ['--effort', r.asked.effort] : [])]
    // It waits for a word on its fourth pipe, so nothing of Claude Code runs before the session holds its
    // role. If the app is gone by then the pipe closes, and it ends instead.
    const child = r.child = spawn('/bin/sh', ['-c', 'read -r _ <&3 || exit 0; exec 3<&-; exec "$@"', 'sh', program, ...args], { cwd: r.session ? r.folder : r.project, env: plan, detached: true, stdio: ['pipe', 'pipe', 'pipe', 'pipe'] })
    child.stdio[3].on('error', () => {})
    const resumed = !!r.session
    let said = ''
    child.stdin.on('error', () => {})
    child.stderr.setEncoding('utf8').on('data', part => { said = (said + part).slice(-4000) })
    // Its last lines are read before its end is.
    const end = Promise.withResolvers()
    r.ended = end.promise
    const over = async () => {
      forget()
      await seat.end().catch(error => console.error('Crew role not settled:', error.message))
      end.resolve(ended(r, child, said))
    }
    child.once('error', error => { said += error.message; if (!child.pid) void over() })
    child.once('close', () => void over())
    // What it left running would hold its output open.
    child.once('exit', () => void seat.end().catch(() => {}))
    byLine(child.stdout, line => {
      if (r.child !== child) return
      let row
      try { row = JSON.parse(line) } catch { return }
      try { read(r, row) } catch (error) {
        console.error('Claude Code line not read:', row?.type, error.message)
        // It would wait for ever.
        if (row?.type === 'control_request' && r.child === child) write(r, { type: 'control_response', response: { subtype: 'error', request_id: row.request_id, error: 'Marlotte couldn’t read this request, so nothing was done.' } })
      }
    })
    const role = await seat.started(child.pid ?? null).catch(() => 'role')
    if (role !== 'held' || closed) {
      r.leaving = role !== 'gone'
      child.stdio[3].destroy()
      await r.ended
      return role === 'gone' || closed ? false : failed(role)
    }
    child.stdio[3].end('go\n')
    try {
      const about = await control(r, { subtype: 'initialize' })
      // Said before any message is given to it.
      if (!about.account?.subscriptionType) {
        const { apiKeySource, tokenSource, apiProvider } = about.account ?? {}
        const from = [apiKeySource, tokenSource, apiProvider].find(x => x && !['none', 'firstParty'].includes(x))
        await leave(r)
        env = undefined
        return closed ? false : failed(from ? 'no-plan' : 'signed-out', from ? { said: from } : {})
      }
      if (ignored.length && r.ignored !== ignored.join()) { r.ignored = ignored.join(); event(r, 'ignored', { text: new Intl.ListFormat('en-GB').format(ignored) }) }
      r.modes = [...new Set([...MODES, about.current_permission_mode].filter(Boolean))]
      r.mode = about.current_permission_mode ?? r.asked.mode
      r.models = (about.models ?? []).map(m => ({ value: m.value, name: m.displayName ?? m.value, about: m.description, real: m.resolvedModel, more: m.overflow === true, auto: m.supportsAutoMode === true,
        levels: m.supportsEffort && Array.isArray(m.supportedEffortLevels) ? m.supportedEffortLevels : [] }))
      r.version = about.claude_code_version
      r.model = r.asked.model ?? 'default'
      r.commands = (about.commands ?? []).map(({ name, description, argumentHint }) => ({ name, about: description, hint: argumentHint }))
      void level(r)
      state(r, r.state === 'starting' ? 'idle' : r.state)
      return true
    } catch {
      await r.ended
      if (resumed && /No conversation found/i.test(said) && !closed) {
        r.session = r.folder = undefined
        r.recall = true
        return begin(r, win)
      }
      return false
    }
  }
  function ended(r, child, said) {
    if (r.child !== child) return
    r.child = undefined
    r.toolsEnd = r.tools?.close?.()
    r.tools = undefined
    for (const { reject } of r.calls.values()) reject(Error('Ended'))
    r.calls.clear()
    const was = r.state, meant = r.leaving || closed, cutting = r.cutting
    settle(r)
    // All it said has been read by now, and it says so before it begins on a message. So what it hadn't begun on
    // was never read, and goes with the next one.
    over(r, { ...is(r.book.all('given'), 'never'), ...is(r.book.all('taken'), cutting ? 'stopped' : 'unanswered') }, cutting ? 'cut' : 'closed')
    r.recalling = undefined
    for (const c of r.changing) delete c.by
    if (r.paying) {
      r.trouble = { why: 'no-plan', said: r.paying }
      r.paying = env = undefined
    } else if (!meant) {
      r.trouble = { why: was === 'starting' ? 'didnt-start' : 'ended', said: said.trim().split('\n').slice(-6).join('\n').slice(-600) }
    } else if (cutting) event(r, 'cut')
    r.leaving = false
    hold(r)
    // It ended before it had a session to go back to.
    if (!r.session) r.recall = true
    state(r, 'off')
    save(r)
  }
  const is = (ids, how) => Object.fromEntries(ids.map(id => [id, how]))
  // Nothing goes on once a turn or the program has ended.
  function settle(r) {
    r.cutting = undefined
    r.waiting.clear()
    for (const i of r.thread) {
      if (i.kind === 'run' || (!i.running && !i.writing && i.ask?.state !== 'waiting')) continue // the owner's command goes on
      delete i.running
      // Cut short, it is still what was said. Claude Code keeps no record of it.
      if (i.writing) { delete i.writing; i.text = i.text.trim(); void record(r, i) }
      if (i.ask?.state === 'waiting') { i.ask.state = 'withdrawn'; i.did = 'no' }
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
  // What it is on now, as its own stream says before the call or the words are whole: thinking, or the input of
  // one tool. A plan's steps are named as each title is finished.
  function making(r, e) {
    const was = JSON.stringify(r.making)
    if (e?.type === 'content_block_start') {
      const { type, name } = e.content_block ?? {}
      r.making = type === 'thinking' ? { thinking: true } : type === 'tool_use' ? { tool: name } : undefined
      r.input = ''
    } else if (e?.type === 'content_block_delta' && e.delta?.type === 'input_json_delta' && r.making?.tool === 'mcp__marlotte__voyage_plan') {
      r.input += e.delta.partial_json ?? ''
      const steps = [...r.input.matchAll(/"title"\s*:\s*("(?:[^"\\]|\\.)*")/g)].flatMap(([, x]) => { try { return [JSON.parse(x).slice(0, 200)] } catch { return [] } })
      if (steps.length !== (r.making.steps?.length ?? 0)) r.making = { ...r.making, steps }
    } else if (e?.type === 'content_block_stop' || e?.type === 'message_stop') { r.making = undefined; r.input = '' }
    if (JSON.stringify(r.making) !== was) { r.rev = ++revision; changed() }
  }
  function read(r, row) {
    r.heard = now().toISOString()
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
        if (!row.parent_tool_use_id) making(r, e)
        if (row.parent_tool_use_id || e?.type !== 'content_block_delta' || e.delta?.type !== 'text_delta') return
        const last = r.thread.findLast(i => i.writing)
        if (last) { last.text += e.delta.text; touch(r, last) }
        else if (e.delta.text.trim()) { begins(r); push(r, { kind: 'role', text: e.delta.text, writing: true }) }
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
      // Only a key or a helper is named here, and not another provider, so this catches some of it and no more.
      if (row.apiKeySource && row.apiKeySource !== 'none') { r.paying = row.apiKeySource; return void leave(r) }
      if (row.permissionMode) r.mode = row.permissionMode
      r.using = row.model
      const had = r.offered?.includes(TOOL)
      r.offered = row.tools
      if (r.offered?.includes(TOOL) !== had) quiz?.equipped()
      const tools = o.tools && row.mcp_servers?.find(s => s.name === 'marlotte')
      if (o.tools && !r.toolless && !['connected', 'pending'].includes(tools?.status)) { r.toolless = true; event(r, 'no-tools') }
      state(r, 'working')
    } else if (row.subtype === 'status' && row.permissionMode) {
      r.mode = row.permissionMode
      r.modes = [...new Set([...(r.modes ?? MODES), r.mode])]
      state(r, r.state)
    } else if (row.subtype === 'task_notification') {
      const i = leftBy(r.thread, row.task_id, row.tool_use_id)
      if (came(i, { status: row.status, summary: row.summary, waits: row.waiting_on_agents || row.no_report_note })) touch(r, i)
    } else if (row.subtype === 'task_started' || (row.subtype === 'task_updated' && row.patch?.status === 'killed')) {
      // One that ended can be sent on again, and a stop can come as this alone.
      const i = leftBy(r.thread, row.task_id), again = row.subtype === 'task_started'
      if (i && (again ? i.came : i.begun) && came(i, again ? { waits: true } : { status: 'killed' })) touch(r, i)
    } else if (row.subtype === 'compact_boundary') event(r, 'compacted')
  }
  const toolItem = (r, id) => id && r.thread.findLast(i => i.kind === 'tool' && i.use === id)
  // A part of a call in the owner's words. A connector can use the same names for something else, so the words are for
  // Claude Code's own tools, and only for what they take. Anything else is its name and its value.
  const PARTS = { command: 'the command', description: 'the description', file_path: 'the file', notebook_path: 'the file', path: 'the folder', content: 'what it writes', new_source: 'what it writes', old_string: 'the edit', new_string: 'the edit', edits: 'the edit', url: 'the address', prompt: 'the instructions', questions: 'the questions', plan: 'the plan', pattern: 'what it looks for', query: 'what it looks for' }
  const DOES = { Bash: { run_in_background: ['runs in the background', 'doesn’t run in the background'], dangerouslyDisableSandbox: ['runs outside the sandbox', 'runs in the sandbox'] }, Edit: { replace_all: ['changes every match', 'changes only one match'] } }
  const FILES = ['Read', 'Edit', 'MultiEdit', 'Write', 'NotebookEdit', 'Glob', 'Grep', 'LS'], connector = name => name.startsWith('mcp__')
  function partOf(name, k, v) {
    const does = Object.hasOwn(DOES, name) && Object.hasOwn(DOES[name], k) && DOES[name][k]
    if (does && [true, false, undefined].includes(v)) return does[v ? 0 : 1]
    if (name === 'Bash' && k === 'timeout' && (v === undefined || Number.isFinite(v) && v > 0)) return v === undefined ? 'no time limit of its own' : `a time limit of ${v / 1000} seconds`
    if (!connector(name) && Object.hasOwn(PARTS, k)) return v === undefined ? `${PARTS[k]} was taken out` : PARTS[k]
    const key = `“${k.slice(0, 60)}”`, raw = JSON.stringify(v)
    return v === undefined ? `${key} was taken out` : `${key} is ${raw.length > 200 ? raw.slice(0, 200) + '…' : raw}`
  }
  // Where a path ends up once its links are followed, also for a file that isn't there yet.
  function leads(path, hops = 40) {
    try { return fs.realpathSync(path) } catch { /* not there, or a link to what isn't */ }
    let to
    try { to = fs.readlinkSync(path) } catch { /* no link */ }
    return to !== undefined && hops ? leads(resolve(dirname(path), to), hops - 1) : dirname(path) === path ? path : join(leads(dirname(path), hops), basename(path))
  }
  // Where a file tool would really land, when a link on the way takes it somewhere other than its path says. macOS's own
  // links, such as /tmp, and one on the way to the folder it works in, aren't news.
  function reaches(r, name, input) {
    const path = FILES.includes(name) && [input?.file_path, input?.notebook_path, input?.path].find(x => typeof x === 'string')
    if (!path) return
    const folder = r.folder ?? '/', home_ = path.replace(/^~(?=\/|$)/, home), said = resolve(folder, home_), at = relative(folder, said)
    const plain = at === '..' || at.startsWith('../') ? said : join(leads(folder), at), real = leads(said)
    return real.replace(/^\/private(?=\/)/, '') === plain.replace(/^\/private(?=\/)/, '') ? undefined : { real, out: (real + '/').startsWith(leads(folder) + '/') ? undefined : true }
  }
  // What each call was before its request, until it is settled.
  const called = new WeakMap()
  // What of it isn't as it was called: a hook of the owner's can rewrite it. Claude Code writes a path out in full for its own
  // file tools, which changes nothing (2.1.351), and gives a plan with the request.
  function altered(r, name, call, input) {
    let from = r.folder ?? '/'
    try { from = fs.realpathSync(from) } catch { /* as it is */ }
    const full = (k, v) => FILES.includes(name) && ['file_path', 'notebook_path', 'path'].includes(k) && typeof v === 'string' ? resolve(from, v.replace(/^~(?=\/|$)/, home)) : v
    return [...new Set([...Object.keys(call ?? {}), ...Object.keys(input ?? {})])].filter(k => !isDeepStrictEqual(full(k, call?.[k]), full(k, input?.[k])) && !(name === 'ExitPlanMode' && ['plan', 'planFilePath'].includes(k) && call?.[k] === undefined))
      .slice(0, 20).map(k => partOf(name, k, input?.[k])).filter((words, n, all) => all.indexOf(words) === n)
  }
  function tool(r, { id, name, input }, parent) {
    const have = toolItem(r, id)
    if (have) {
      if (parent) have.parent = parent
      // The request came before the call it is for.
      const asked = r.requests?.get(have), changed = asked && have.ask?.state === 'waiting' ? altered(r, name, input, asked.input) : []
      if (changed.length) { have.ask.changed = changed; touch(r, have) }
      return have
    }
    if (!parent) begins(r)
    // Which goal a Voyage was made for: another may have been sent meanwhile.
    const item = push(r, { kind: 'tool', use: id, name, input: bounded(input), running: true, ...(parent ? { parent } : {}), ...(name === 'mcp__marlotte__voyage_create' ? { turn: on(r) } : {}) })
    called.set(item, { name, input })
    const of = r.book.owner(r.book.all('taken')[0] ?? r.book.all('given')[0])
    if (of) { r.ran.push({ of, use: id, name, input: bounded(input, 300), at: item.at, ...(parent ? { parent } : {}) }); save(r) }
    return item
  }
  // With `cuts`, how much was left out is counted there. Without, it is said in the text itself.
  function bounded(value, most, cuts) {
    if (typeof value === 'string' && cuts) { cuts.more += Math.max(0, value.length - most); return value.slice(0, most) }
    if (typeof value === 'string') return cut(value, most)
    if (Array.isArray(value)) return (most === ASKED ? value : value.slice(0, 200)).map(v => bounded(v, most, cuts))
    return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, bounded(v, most, cuts)])) : value
  }
  function replied(r, row) {
    const parent = row.parent_tool_use_id
    if (!parent) { const i = r.thread.findIndex(i => i.writing); if (i >= 0 && row.message?.content?.some(b => b.type === 'text')) { r.thread.splice(i, 1); r.rev = ++revision } }
    for (const b of row.message?.content ?? []) {
      // Claude Code's own words, not the role's. The end of the turn has them too.
      if (row.error && row.error !== 'max_output_tokens') { if (!parent) r.failing = row.error }
      else if (b.type === 'text' && b.text.trim() && !parent) { begins(r); void record(r, push(r, { id: row.uuid, kind: 'role', text: b.text.trim() })) }
      if (b.type === 'tool_use') tool(r, b, parent)
    }
  }
  // It has done something, so it has begun on all it had taken by then.
  const begins = r => { for (const uuid of r.book.all('taken')) r.begun.add(uuid) }
  // Claude Code has taken it: it stands where the work reached it.
  function taken(r, uuid) {
    const i = r.book.how(uuid) === 'given' && r.thread.find(i => i.id === r.book.owner(uuid))
    if (!i) return false
    r.failing = undefined
    r.book.settle({ [uuid]: 'taken' })
    // What came before it has reached it with it.
    if (r.recalling === uuid) r.recall = r.recalled = r.recalling = undefined
    if (r.changing.some(c => c.by === uuid)) { r.changing = r.changing.filter(c => c.by !== uuid); save(r) }
    restate(r)
    r.thread.splice(r.thread.indexOf(i), 1)
    enter(r, i, x => x.queued || x.sending || x.later)
    touch(r, i)
    prune(r)
    // One that had been waiting begins after the last turn's end.
    if (r.state === 'idle') state(r, 'working')
    seen(r)
    return true
  }
  // The Engine is told only what is so: everything up to here was given to Claude Code. It never passes one that
  // wasn't, or that nobody can tell of, and nothing here goes by it.
  function seen(r) {
    let through
    for (const i of r.thread.filter(i => ['you', 'run'].includes(i.kind) && i.last).sort((a, b) => a.seq - b.seq)) {
      if (i.kind === 'run') { if (runWaits(r, i)) break; continue }
      const at = r.book.where(i.id)
      if (['waits', 'given', 'unsure'].includes(at) || at === 'removed' && !r.book.reached(i.id)) break
      through = i.last
    }
    if (through && through !== r.seen) void inLine(r, async () => { const { claim } = r.held, out = await o.engine.seen(claim, r.words, through); if (out.state === 'ok') r.seen = through; lose(r, claim, out) })
  }
  const printed = text => { const from = /<local-command-std(?:out|err)>/.exec(text), at = from ? from.index + from[0].length : 0, to = from ? text.indexOf('</local-command-std', at) : -1; return to < 0 ? undefined : text.slice(at, to).trim() }
  function returned(r, row) {
    const { content } = row.message ?? {}
    if (row.isReplay) {
      if (taken(r, row.uuid)) return
      const out = typeof content === 'string' && printed(content)
      if (out && row.local_command_run?.command !== 'model') push(r, { kind: 'note', text: cut(out) })
      return
    }
    if (!Array.isArray(content)) return
    for (const b of content) {
      const i = b.type === 'tool_result' && toolItem(r, b.tool_use_id)
      if (!i) continue
      outcome(r, i, b, row.tool_use_result)
      touch(r, i)
      const ran = r.ran.find(t => t.use === i.use)
      if (ran) { ran.done = i.error ? 'error' : 'ok'; save(r) }
      // It saved a Page, so one that is open shows it now.
      if (!i.error && /^mcp__marlotte__page_(save|make)$/.test(i.name)) o.pagesChanged?.(/"page":"([^"]+)"/.exec(i.output)?.[1])
    }
  }
  // As 2.1.351 says that a call was not made, and as Marlotte does.
  const REFUSED = /^(<tool_use_error>|PreToolUse:\S+ hook error|Permission to use \S+ .*has been denied|The owner said no to this\.$)/s
  function outcome(r, i, b, more) {
    delete i.running
    i.ended = now().toISOString()
    called.delete(i)
    if (b.is_error) i.error = true
    i.output = cut(typeof b.content === 'string' ? b.content : (b.content ?? []).map(x => x.type === 'text' ? x.text : `[${x.type}]`).join('\n'))
    // An error can be a refusal or something that half worked. Only Claude Code's own words for its own tools tell which.
    if (i.error && !(i.name === 'Bash' && /^Exit code \d/.test(i.output))) i.did = !connector(i.name) && REFUSED.test(i.output) ? 'no' : 'unsure'
    // It ended though the owner never answered: a hook of theirs did, which can change the call and doesn't say how.
    if (i.ask?.state === 'withdrawn' && i.did !== 'no' && (!i.error || i.did === undefined)) { i.ask.state = 'hooked'; i.did = 'unsure' }
    if (Array.isArray(more?.structuredPatch) && more.structuredPatch.length) i.patch = cut(more.structuredPatch.map(h => `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@\n${h.lines.join('\n')}`).join('\n'))
    // Told in fields of their own, never by what it printed: how a command it left running stands, and that one was
    // only started. How that ends is said later (`came`).
    const exit = more?.exitCode ?? more?.task?.exitCode
    if (['TaskOutput', 'BashOutput'].includes(i.name) && Number.isInteger(exit)) i.exit = exit
    const task = more?.backgroundTaskId ?? more?.agentId
    if (task) i.task = task
    if (i.error || !(more ? more.backgroundTaskId || more.isAsync === true || more.status === 'async_launched' : i.input?.run_in_background === true)) delete i.came
    else if (!i.came) i.begun = true
    if (i.name === 'AskUserQuestion' && more?.answers) i.answers = more.answers
    if (i.name === 'TaskCreate' && more?.task?.id) r.tasks.set(String(more.task.id), i.input.subject)
    if (i.name === 'TaskUpdate') i.about = r.tasks.get(String(i.input.taskId))
  }
  // What became of something it left running, as Claude Code says itself (2.1.351). `completed` is also said of a helper
  // that only waits for work of its own, and of one that ran out of turns. The last one said replaces those before it.
  // Every other call tells how it ended in its own result.
  function came(i, { status, summary = '', waits }) {
    if (!i || !(i.running || i.begun || i.came)) return false
    const goes = waits || (status === 'completed' ? /" is waiting on its own background work$/.test(summary) : status === undefined && /" is working again: /.test(summary))
    if (goes) { delete i.came; i.begun = true; return true }
    if (typeof status !== 'string') return false
    delete i.begun
    i.came = status === 'killed' || (status === 'completed' && /" stopped at its \S+-turn limit(?: \(partial result\))?$/.test(summary)) ? 'stopped' : ['completed', 'failed', 'stopped'].includes(status) ? status : 'ended'
    return true
  }
  // Its call has one id and the work another, and only the work's is always told.
  const leftBy = (items, task, use) => items.findLast(i => i.kind === 'tool' && task && i.task === task) ?? items.findLast(i => i.kind === 'tool' && use && i.use === use)
  // The same in its own record. Only the head of each is Claude Code's: a helper's own words come after it, and may
  // look like another one. Where several came as one message, it says how long each is.
  const HEAD = /^<task-notification>\n<task-id>([^<]*)<\/task-id>(?:\n<tool-use-id>([^<]*)<\/tool-use-id>)?(?:\n<task-type>[^<]*<\/task-type>)?(?:\n<output-file>[^<]*<\/output-file>)?(?:\n<status>([^<]*)<\/status>)?(?:\n<summary>([\s\S]*?)<\/summary>)?/
  function notices(text, sizes) {
    const out = []
    for (let n = 0, at = 0; n < Math.max(1, sizes.length); n++) {
      at = text.indexOf('<task-notification>', at)
      const [, task, use, status, summary] = at < 0 ? [] : HEAD.exec(text.slice(at)) ?? []
      if (task === undefined) break
      out.push({ task, use, status, summary })
      at += sizes[n] ?? 0
    }
    return out
  }
  function finished(r, row) {
    const cutting = r.cutting, failed = row.is_error || (row.subtype && row.subtype !== 'success')
    settle(r)
    const words = String(row.result ?? row.errors?.join('\n') ?? ''), signIn = !cutting && failed && r.failing === 'authentication_failed'
    const taken = r.book.all('taken'), undone = signIn ? taken.filter(uuid => !r.begun.has(uuid)) : []
    // The line about signing in says how to go on. With others to send again it says that, so what was begun says
    // for itself that it got no answer.
    if (signIn) refused(r, words, !undone.includes(taken.at(-1)))
    r.begun.clear()
    over(r, { ...is(taken, cutting ? 'stopped' : signIn && !undone.length ? 'ended' : failed ? 'unanswered' : 'answered'), ...is(undone, 'refused') }, cutting ? 'cut' : failed ? 'failed' : 'done')
    if (cutting) event(r, 'cut')
    else if (failed) {
      if (!signIn) event(r, 'failed', words ? { text: words.slice(0, 600) } : {})
    }
    state(r, 'idle')
    void gather(r)
    // The first that waited for this goes, unless Claude Code has another to read already. After Stop, or a turn
    // that failed, they stay until the owner sends or removes them, whatever is said after.
    if (cutting || failed) return hold(r)
    const next = !r.thread.some(i => i.queued || i.sending) && r.thread.find(i => i.later === true)
    if (next && !release(r, next).ok) hold(r)
  }
  // It couldn't sign in. A message it did nothing about is ready to send again, to one started afresh, which
  // reads the sign-in anew.
  function refused(r, words, begun) {
    r.stale = true
    event(r, 'signed-out', { ...(words.trim() ? { text: brief(words.trim()) } : {}), ...(begun ? { begun } : {}) })
  }
  const leaveStale = async r => { if ((r.lost || r.stale) && !working(r)) { if (r.stale) env = undefined; await leave(r) } }
  async function resend(r, i, missed, win) {
    await leaveStale(r)
    const ready = ((r.child && !r.starting) || await start(r, win).catch(() => false)) && r.child && !r.leaving
    for (const x of [...missed, i]) { delete x.sending; touch(r, x) }
    if (ready) hand(r, i, missed)
  }

  // ---- What it asks ----
  // A message to Marlotte's tools. They are this session's own, so what it asks is asked as its role.
  async function serves(r, request_id, { server_name, message }) {
    const { child, tools } = r
    // Written down before it is begun, until this session has been told what came of it.
    const tool = server_name === 'marlotte' && tools?.changes?.(message), title = message?.params?.arguments?.title
    const one = tool && { tool, text: typeof title === 'string' ? title.slice(0, 200) : undefined, at: now().toISOString(), child }
    if (one) { r.changing.push(one); save(r) }
    const reply = server_name === 'marlotte' && tools?.answer ? await tools.answer(message)
      : { jsonrpc: '2.0', id: message?.id ?? null, error: { code: -32601, message: 'No such server' } }
    if (one) {
      if (r.child === child) r.changing.splice(r.changing.indexOf(one), 1)
      else { one.done = !reply?.error && !reply?.result?.isError; unfinished(r) }
      save(r)
    }
    if (r.child === child) write(r, { type: 'control_response', response: { subtype: 'success', request_id, response: { mcp_response: reply ?? { jsonrpc: '2.0', result: {}, id: 0 } } } })
  }
  // What the owner is told of a change whose session ended first. One that was finished shows for itself.
  const left = r => r.changing.filter(c => c.child === undefined || c.child !== r.child && c.done !== undefined)
  function unfinished(r) {
    for (const c of left(r)) if (c.done) { const i = unheard(r.thread, c); if (i) touch(r, Object.assign(i, { finished: true })) }
    for (const c of left(r)) if (!c.done && !c.said) {
      c.said = true
      // The message it was done for says it, beside its own Ask again, if that got no answer. When nobody can tell
      // which that was, it stands on a line of its own.
      const tool = unheard(r.thread, c), of = r.ran.find(t => t.use === tool?.use)?.of
      const i = of && r.thread.find(i => i.id === of)
      if (i?.unanswered === 'no') touch(r, Object.assign(i, { half: [...i.half ?? [], c.text ?? ''] }))
      else push(r, { kind: 'event', event: 'unfinished', at: c.at, text: c.text })
    }
  }
  function asks(r, { request_id, request }) {
    if (request?.subtype === 'mcp_message') return void serves(r, request_id, request).catch(error => {
      console.error('Marlotte’s tools not answered:', error.message)
      if (r.child) write(r, { type: 'control_response', response: { subtype: 'error', request_id, error: 'Marlotte couldn’t answer this. Look at what’s there before you do it again.' } })
    })
    if (request?.subtype !== 'can_use_tool')
      return write(r, { type: 'control_response', response: { subtype: 'error', request_id, error: 'Not supported by this app' } })
    const i = tool(r, { id: request.tool_use_id ?? request_id, name: request.tool_name, input: request.input })
    // What Allow allows is what the request says, whatever the call said before it. So that is what is shown.
    const call = called.get(i), changed = call ? [...(call.name === request.tool_name ? [] : ['the tool']), ...altered(r, request.tool_name, call.input, request.input)] : []
    i.name = request.tool_name
    const cuts = { more: 0 }
    i.input = bounded(request.input, ASKED, cuts)
    if (changed.length) {
      const ran = r.ran.find(t => t.use === i.use)
      if (ran) { ran.name = i.name; ran.input = bounded(request.input, 300); save(r) }
    }
    const lands = reaches(r, request.tool_name, request.input), more = always(request.permission_suggestions, typeof request.input?.command === 'string' ? request.input.command : '')
    // Asked again about the same call, only the newest can be answered, and the end of an older one ends nothing.
    for (const [id, x] of r.waiting) if (x === i) r.waiting.delete(id)
    // The exact request is kept beside the item. Only what is shown is shortened.
    r.waiting.set(request_id, i)
    r.requests ??= new WeakMap()
    r.requests.set(i, { id: request_id, input: request.input, updates: more?.updates })
    i.ask = { state: 'waiting', request: request_id, ...(request.title || request.decision_reason ? { why: String(request.title ?? request.decision_reason).slice(0, 600) } : {}),
      ...(request.blocked_path ? { path: request.blocked_path } : {}), ...lands, ...(changed.length ? { changed } : {}), ...(cuts.more ? { missing: cuts.more } : {}), ...(more ? { always: more.words, keeps: more.keeps } : {}) }
    touch(r, i)
    state(r, 'waiting')
  }
  const resumeWork = r => { if (r.state === 'waiting' && !r.waiting.size) state(r, 'working') }
  // All of a request that was too long to show at once.
  function whole(r, { id, request }) {
    const i = r.thread.find(i => i.id === id), asked = i && r.requests?.get(i)
    if (!asked || i.ask?.state !== 'waiting') return { refused: 'state' }
    if (request !== asked.id) return { refused: 'changed' }
    i.input = asked.input
    delete i.ask.missing
    touch(r, i)
    return { ok: true }
  }
  function answer(r, { id, request, behavior, message, answers }) {
    const i = r.thread.find(i => i.id === id)
    const asked = i && r.requests?.get(i)
    if (!asked || i.ask?.state !== 'waiting' || !r.child) return { refused: 'state' }
    // The answer is for what the owner was looking at.
    if (request !== asked.id) return { refused: 'changed' }
    // Nor for a part he hasn't been shown.
    if (i.ask.missing && behavior !== 'deny') return { refused: 'missing' }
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
    // The owner's words are on disk before Claude Code has them: if everything stops now, they are asked again with the message.
    const t = r.ran.find(t => t.use === i.use), words = behavior === 'deny' && message?.trim()
    if (t && (words || i.answers)) { Object.assign(t, words ? { said: words } : { answers: i.answers }); save(r) }
    write(r, { type: 'control_response', response: { subtype: 'success', request_id: asked.id, response } })
    r.waiting.delete(asked.id)
    i.ask.state = behavior === 'deny' ? 'denied' : behavior === 'always' ? 'always' : 'allowed'
    if (behavior === 'deny' && message?.trim()) i.ask.said = message.trim()
    delete i.ask.missing
    i.input = bounded(i.input, ASKED)
    touch(r, i)
    resumeWork(r)
    return { ok: true }
  }

  // ---- What the owner does ----
  const KINDS = ['New Voyage', 'Mission', 'Voyage', 'Page', 'Decision', 'Result']
  // What the owner writes on the page of a Voyage that isn't recorded yet. It stays true of what they write there next.
  const starting = ({ id, name }) => `[From Marlotte: the owner is starting a new Voyage here${id === 'ship' ? '' : `, in the Mission with id ${JSON.stringify(id)}`}.${name === 'Untitled' ? '' : ` They named it ${JSON.stringify(name)}. Keep that title.`} Unless you have recorded it already, record it with mcp__marlotte__voyage_create before anything else. Its page opens for them then.]\n\n`
  const fits = about => KINDS.includes(about?.kind) && [about.id, about.name].every(s => typeof s === 'string' && s && s.length <= 500) && (about.passage === undefined || about.kind === 'Page' && passage(about.passage))
  const block = url => {
    need(drafts.picture(url))
    const [, type, data] = /^data:([^;]+);base64,(.+)$/.exec(url)
    return { type: 'image', source: { type: 'base64', media_type: type, data } }
  }
  const picked = ({ text, blocks, words, revision, behind }) => ({ text, blocks, ...(words ? { words } : {}), ...(revision ? { revision } : {}), ...(behind ? { behind } : {}) })
  const same = about => about ? { about: { kind: about.kind, id: about.id, name: about.name, ...(about.passage ? { passage: picked(about.passage) } : {}) } } : {}
  // What is in the box as the record has it. A picture is {name, file}, or {name, src} when it couldn't be kept.
  function written(text, pictures, about, pieces = []) {
    need(Array.isArray(pieces) && pieces.length <= 20 && pieces.every(x => ['file', 'link', 'text'].includes(x?.kind) && [x.text, x.name].every(s => typeof s === 'string' && s.length <= 1_000_000 && s.isWellFormed())))
    need(typeof text === 'string' && text.length <= 1_000_000 && text.isWellFormed() && Array.isArray(pictures) && pictures.length <= 20)
    need(pictures.every(p => p && typeof p.name === 'string' && p.name.length < 300) && (about === undefined || fits(about)))
    return { text, ...(pictures.length ? { pictures: pictures.map(({ name, file }) => ({ name, ...(file ? { file } : {}) })) } : {}), ...(pieces.length ? { pieces: pieces.map(({ kind, text, name }) => ({ kind, text, name })) } : {}), ...same(about) }
  }
  // A command is Claude Code's own, so nothing goes in front of it. A path or any other words that start with "/" are the owner's.
  // The window takes what is attached off a command before it sends one, so words that come with something are never one.
  const command = (r, { text, about }) => { const name = !about && /^\/(\S+)/.exec(text)?.[1]; return !!name && (r.commands?.length ? r.commands.some(c => c.name === name) : /^[\w:-]+$/.test(name)) }
  // The press. One write takes it out of the box, and from there it goes, or says that it didn't. `apart` is
  // words that were never in the box.
  // `keys` are of what it carries. `later` is one the owner wants to wait until this turn is done.
  function send(r, { text = '', pictures = [], about, apart, repeats, keys = [], later }, win) {
    pictures = pictures.map(p => p?.src ? (block(p.src), { ...p, file: shots.keep(p.src) || undefined }) : p)
    const words = written(text, pictures, about)
    // Something newer is said with no turn going on: nothing older follows it by itself.
    if (!apart && !working(r)) hold(r)
    need(text.trim() || pictures.length)
    if (!r.project) return { refused: 'project' }
    const press = { id: randomUUID(), at: now().toISOString(), ...words, ...(repeats ? { repeats } : {}), ...(later === true && working(r) ? { later: true } : {}) }
    const all = [...carried(r).filter(a => !keys.includes(a.key)), ...keys.map(key => ({ key, press: press.id }))]
    if (!put(r, { ...(apart ? box(r) : { text: '', ...beyond(r) }), sent: [...sent(r), press], ...(all.length ? { carried: all } : {}) })) return { refused: 'unsaved' }
    // One that couldn't be kept is still here to send until the app closes.
    const images = pictures.map(p => p.src ?? shots.read(p.file)), here = images.filter(Boolean)
    push(r, { ...line(press), ...(press.later ? {} : { sending: true }), ...(here.length ? { images: here } : {}), ...(here.length < images.length ? { missing: pictures.filter((_, n) => !images[n]).map(p => p.name) } : {}) })
    if (!press.later) void deliver(r, press, win)
    return { ok: true, id: press.id }
  }
  // One that waited goes now: the owner said so, or the turn it waited for is done. It takes its place after
  // what was said meanwhile.
  function release(r, { id }, win) {
    if (!change(r, id, ({ later, ...p }) => p, false)) return { refused: 'unsaved' }
    const i = r.thread.find(i => i.id === id), press = owing(r).find(p => p.id === id)
    r.thread.splice(r.thread.indexOf(i), 1)
    delete i.later
    push(r, Object.assign(i, { sending: true }))
    void deliver(r, press, win)
    return { ok: true }
  }
  const later = (r, fn) => r.resends = (r.resends ?? Promise.resolve()).then(fn).catch(error => console.error('Message not sent:', error.message))
  // The same press, sent again.
  function again(r, { id }, win) {
    const press = owing(r).find(p => p.id === id), i = r.thread.find(i => i.id === id)
    // Only the owner can send one that may have been read, and it goes by itself.
    if (i?.unsure && !i.sending) {
      i.sending = true
      touch(r, i)
      later(r, () => resend(r, i, [], win))
      return { ok: true }
    }
    if (i?.unsent && !i.sending) {
      // All that wait go, as one message. Nothing goes with a command, so one of those goes by itself.
      const list = unseen(r)
      let missed = []
      for (const [n, x] of list.entries()) {
        x.sending = true
        touch(r, x)
        const next = list[n + 1]
        if (next && ![x, next].some(x => command(r, x))) { missed.push(x); continue }
        const before = missed
        missed = []
        later(r, () => resend(r, x, before, win))
      }
      return { ok: true }
    }
    if (!press || !i || r.going.has(id)) return { refused: 'state' }
    if (press.later) return release(r, press, win)
    delete i.stuck
    delete i.why
    i.sending = true
    touch(r, i)
    void deliver(r, press, win)
    return { ok: true }
  }
  // A message whose turn ended without an answer, or that the owner stopped, as a new press.
  function repeat(r, { id }, win) {
    const i = r.thread.find(i => i.id === id)
    if (!['no', 'stopped'].includes(i?.unanswered)) return { refused: 'state' }
    const pictures = sent(r).find(p => p.kept === id)?.pictures ?? (i.pictures ?? []).map(name => ({ name }))
    const out = send(r, { text: i.text, pictures, about: i.about, apart: true, repeats: id, keys: carriedBy(r, i) }, win)
    if (out.ok) over(r, {})
    return out
  }
  function drop(r, { id }, replaced) {
    // The Engine has it, so it stays in the conversation, taken back.
    const read = r.thread.find(i => i.id === id)
    if ((read?.unsent || read?.unsure) && !read.sending) {
      if (!r.book.set({ [id]: { ids: {}, ...r.book.get(id), removed: true } })) return { refused: 'unkept' }
      over(r, {})
      return { ok: true }
    }
    const press = owing(r).find(p => p.id === id)
    // One the Engine may have can't be taken back.
    if (!press || press.asked || r.going.has(id)) return { refused: 'state' }
    unstick(r, press)
    put(r, { ...box(r), sent: sent(r).filter(p => p.id !== id), ...(box(r).carried ? { carried: carried(r).flatMap(a => a.press !== id ? [a] : replaced ? [] : [{ ...a, dropped: true }]) } : {}) }, true)
    restate(r)
    return { ok: true }
  }
  function undo(r, { id }) {
    if (!r.thread.some(i => i.id === id) || !r.book.undoable(id)) return { refused: 'state' }
    const { removed, left, ...e } = r.book.get(id)
    if (!r.book.set({ [id]: e })) return { refused: 'unkept' }
    over(r, {})
    return { ok: true }
  }
  async function deliver(r, press, win) {
    r.going.add(press.id)
    let why
    try { why = await give(r, press, win) } catch (error) { console.error('Message not sent:', error.message); why = 'start' }
    r.going.delete(press.id)
    // When the app is closing, the record says it when it opens again.
    const i = r.thread.find(i => i.id === press.id), left = owing(r).find(p => p.id === press.id)
    if (!why || closed || !i || !left) return
    delete i.sending
    touch(r, Object.assign(i, stuck(left), { why }))
    hold(r)
  }
  // What Claude Code is given for a message: with it goes what `hand` writes down for it and nothing
  // else, in the order the owner said it. One asked again stands where it was first said, so what the
  // owner said last is what they say now.
  function pack(r, item, along, back, head) {
    const { text } = item, bare = command(r, item)
    // Names are the owner's own data, so they go as quoted text on one line.
    const has = ({ about }) => {
      if (!about) return ''
      if (about.kind === 'New Voyage') return starting(about)
      const p = about.passage, where = p && [p.revision && `revision ${p.revision}`, p.blocks.length && `paragraphs ${JSON.stringify(p.blocks)}`].filter(Boolean).join(', ')
      return `[From Marlotte: the owner has the ${about.kind} ${JSON.stringify(about.name)} open, id ${JSON.stringify(about.id)}.` + (p ? ` They selected ${p.words ? 'these words' : 'these blocks'} in it${where && ` (${where})`} and this is about them. They stand between the marks below.` +
        (p.behind ? ' Their latest changes to the Page aren’t saved, so page_read may give older words than these.' : '') + ' If they ask for a change, read the Page and save it with only those paragraphs changed.' : '') + ']\n\n'
    }
    const first = i => { for (let at; (at = r.thread.find(x => x.id === r.book.get(i.id)?.repeats));) i = at; return i.seq }
    const order = r.book.get(item.id)?.repeats ? [...along, item].sort((a, b) => first(a) - first(b)) : [...along, item], last = order.findLast(i => i.kind === 'you')
    const all = order.filter(i => i.kind === 'you').map(i => pictured(r, i))
    const shots = all.flatMap(i => i.images ?? []), lost = all.flatMap(i => i.images ? i.missing ?? [] : i.pictures ?? []).length
    const without = lost && !bare ? `[From Marlotte: ${lost === 1 ? 'a picture' : lost + ' pictures'} the owner attached couldn’t be kept, so you don’t have ${lost === 1 ? 'it' : 'them'}.]\n\n` : ''
    // Claude Code's own record has one it couldn't sign in for, though the owner has taken it back.
    const removed = back.length ? quoted('removed', 'what the owner took back, so don’t act on it', back.map(i => i.text).join('\n\n')) : ''
    const beside = head + (bare ? '' : all.map(i => repeated(r, i)).join('')) + removed + without
    // One the app put together carries a key.
    const again = i => i.id === item.id && last.id !== item.id, was = i => r.book.had(r.book.get(i.id)?.repeats ?? i.id)
    const as = i => i.kind === 'run' ? { text: runWords(runs.lived(i)), record: RAN } : ({ text: i.text, lead: (again(i) ? '[From Marlotte: this is the one the owner asks again.]\n' : '') + has(i), about: selected(i), made: !!carriedBy(r, i).length, unseen: !(again(i) ? was(i) : r.book.had(i.id)) })
    const given = bare ? text : packed({ beside, along: order.filter(i => i !== last).map(as), item: as(last) })
    return shots.length ? [...shots.map(block), ...(given ? [{ type: 'text', text: given }] : [])] : given
  }
  // What is said of a message Claude Code may have had before.
  function repeated(r, { id }) {
    const { ids = {}, repeats } = r.book.get(id) ?? {}, ran = repeats ? done(r, repeats) : [], told = repeats ? r.ran.filter(t => t.of === repeats && !t.done && (t.said || t.answers)) : []
    return (repeats ? '[From Marlotte: this is the owner’s earlier message again. ' + (r.book.where(repeats) === 'stopped' ? 'They stopped you before it was done.' : 'Its turn ended before an answer.') + ']\n\n' +
      (ran.length ? quoted('done', 'what may already have run for it, so check what that did before you repeat any', (ran.length > 40 ? `(${ran.length - 40} before these)\n` : '') + ran.slice(-40).map(i => `- ${i.name} ${JSON.stringify(i.input).slice(0, 300)}`).join('\n')) : '') : '')
      + (told.length ? quoted('answered', 'what the owner answered when you had asked them, before it ended', told.map(t => t.answers ? Object.entries(t.answers).map(([q, a]) => `- ${JSON.stringify(q)}: ${JSON.stringify(a)}`).join('\n') : `- ${t.name} ${JSON.stringify(t.input).slice(0, 300)}: no. ${JSON.stringify(t.said)}`).join('\n')) : '')
      + (Object.values(ids).includes('unsure') ? '[From Marlotte: the owner sends this again, because nobody can tell whether you had it before. Check what is done already before you do it.]\n\n' : '')
  }
  // A message to Claude Code, once its record has the id it goes under. If that can't be written it isn't given, and waits.
  function hand(r, item, missed = unseen(r).filter(i => i.seq < item.seq)) {
    const bare = command(r, item), uuid = r.book.next(item.id)
    // A slash command is Claude Code's own, so nothing goes with it, before it or in front of it.
    const along = bare ? [] : [...new Set([...r.thread.filter(i => i.kind === 'run' && i.unsent), ...missed, item].flatMap(i => [...companions(r, i.id), i]))].filter(i => i !== item).sort((a, b) => a.seq - b.seq)
    const back = bare ? [] : r.thread.filter(i => i.undo), earlier = !bare && r.recall && !r.recalling ? recall(r.thread.map(runs.lived), r.title, i => carriedBy(r, i).length) : undefined
    const cut = bare ? [] : left(r).filter(c => !c.by)
    const undone = cut.map(c => `[From Marlotte: your last session ended while you were using ${c.tool}${c.text ? ` for ${JSON.stringify(c.text)}` : ''}. ${c.done ? 'It was finished, so don’t do it again.' : 'It may be only partly done. Look at what’s there before you do it again.'}]\n\n`).join('')
    const content = pack(r, item, along, back.filter(i => r.book.had(i.id)), (earlier?.text ?? '') + undone)
    if (!r.book.give(uuid, item.id, along.map(recordOf), back.map(i => i.id), item.at)) { restate(r); save(r); return }
    // Until it has begun on this, a program that ends takes neither with it.
    if (!bare) r.recalling ??= r.recall ? uuid : undefined
    for (const c of cut) c.by = uuid
    restate(r)
    // It goes after what was said before.
    if (earlier && !r.recalled) {
      r.recalled = true
      r.thread.splice(r.thread.indexOf(item), 1)
      event(r, earlier.whole ? 'recalled' : 'recalled-part')
      push(r, item)
    }
    save(r)
    write(r, { type: 'user', uuid, parent_tool_use_id: null, message: { role: 'user', content } })
    if (r.state === 'idle') state(r, 'working')
  }
  // Undefined once it has gone, or why it hasn't.
  async function give(r, press, win) {
    const { text } = press, { images = [], missing } = r.thread.find(i => i.id === press.id) ?? shotsOf(press)
    // Without the role it would answer as nobody.
    await leaveStale(r)
    // What the last one had begun is finished before another begins.
    await r.toolsEnd
    if (!r.child || r.starting) { if (!(await start(r, win))) return 'start' }
    if (!r.child || r.leaving) return 'state'
    // Something said before may be there though nobody saw the answer.
    if ((!r.whole || owing(r).some(p => p.asked)) && !(await gather(r))) return 'record'
    // In the order they were said.
    for (const i of r.thread) if (i.unrecorded) void record(r, i)
    // The Engine has the owner's words before Claude Code does.
    const kept = await inLine(r, async () => {
      const out = await tell(r, owing(r).find(p => p.id === press.id) ?? press)
      if (out.state === 'posted') keep(r, out)
      return out
    })
    if (kept.state !== 'posted') return 'record'
    // Read from the Engine already. If Claude Code has had it too, there is nothing left to send.
    const read = r.thread.find(i => i.kind === 'you' && kept.messages.includes(i.last))
    if (read && r.book.where(read.id) !== 'waits') { touch(r, Object.assign(read, { press: press.id })); return }
    if (read) r.thread.splice(r.thread.indexOf(read), 1)
    // It names what it carries, as the Engine's copy does, so it is known for the app's own whenever it goes again.
    const keys = carriedBy(r, press), { at, ...words } = line(press), one = { ...words, ...(keys.length ? { keys } : {}), id: uuidOf(kept.messages[0]), last: kept.messages.at(-1), seq: kept.seq, ...(images.length ? { images } : {}), ...(missing ? { missing } : {}) }
    // After those that wait to be read.
    const item = push(r, { ...one, queued: true })
    restate(r)
    if (r.child && !r.leaving) hand(r, item)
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
  // Those still in the old folder while it changes. Nothing starts or is sent there meanwhile.
  const moving = new Set()
  let settling
  // The Ship's folder, for the whole crew. A session can't move, so each starts another.
  async function pick(r, win) {
    const busy = () => { const x = [...roles.values()].find(x => working(x) || x.starting || x.going.size || x.thread.some(i => i.sending)); return x && { refused: 'busy', why: `${x.title} is ${x.state === 'starting' ? 'starting' : 'working'}. Change the folder when that’s done.` } }
    if (busy()) return busy()
    const chosen = await o.pick(win)
    if (!chosen) return { refused: 'cancelled' }
    need(isAbsolute(chosen) && fs.statSync(chosen).isDirectory())
    if (moving.size) return CHANGING
    if (busy()) return busy()
    // Where it really is, so a link pointed elsewhere later moves nobody.
    const real = fs.realpathSync(chosen)
    records.writeJson(shared, { project: real })
    const moved = project !== real
    project = real
    for (const x of roles.values()) moving.add(x)
    settling = (async () => {
      for (const x of moving) {
        if (moved && (x.session || x.child)) {
          // Only the one he is talking to starts afresh. The others are given what was said.
          if (x === r) await renew(x)
          else { await leave(x); x.session = x.folder = x.tree = undefined; x.recall = true; x.tasks.clear() }
        }
        Object.assign(x, { project, trouble: undefined, rev: ++revision })
        if (x === r || x.held) save(x)
        moving.delete(x)
      }
    })().finally(() => { moving.clear(); settling = undefined })
    await settling
    changed()
    // There to talk to at once, when it has its role already.
    if (r.held) void start(r).catch(() => {})
    return { ok: true }
  }
  // In a copy of its own, or in the project itself. A session can't move, so another one starts.
  async function place(r, value) {
    need(['copy', 'project'].includes(value))
    if (r.direct === (value === 'project')) return { ok: true }
    if (r.session || r.child) { const out = await renew(r); if (!out.ok) return out }
    r.direct = value === 'project'
    save(r)
    return { ok: true }
  }
  async function renew(r) {
    if (working(r)) return { refused: 'busy' }
    hold(r)
    await leave(r)
    // What was said belongs before the new one.
    for (const i of r.thread) if (i.unrecorded) void record(r, i)
    await Promise.race([r.line, wait(3000)])
    if (r.session) r.tree = undefined
    r.session = r.folder = r.trouble = undefined
    r.recall = false
    r.tasks.clear()
    if (r.thread.length) r.renewed = { at: event(r, 'new').at, after: Math.max(r.through ?? 0, r.last ?? 0) }
    save(r)
    r.rev = ++revision
    changed()
    return { ok: true }
  }
  // How hard it thinks, and the model it would use next, as Claude Code itself has them now. One too old to say
  // leaves both unsaid, and the page then offers no level.
  async function level(r) {
    const { applied } = await control(r, { subtype: 'get_settings' }).catch(() => ({}))
    r.effort = typeof applied?.effort === 'string' ? applied.effort : undefined
    r.real = typeof applied?.model === 'string' ? applied.model : undefined
    r.rev = ++revision
    changed()
  }
  async function choose(r, what, value) {
    need(typeof value === 'string' && value.length < 200)
    if (what === 'mode') need((r.modes ?? MODES).includes(value))
    if (what === 'effort') need((r.models ?? []).some(m => m.levels.includes(value)))
    if (r.child) {
      try {
        const out = await control(r, what === 'mode' ? { subtype: 'set_permission_mode', mode: value } : what === 'effort' ? { subtype: 'apply_flag_settings', settings: { effortLevel: value } } : { subtype: 'set_model', model: value })
        if (what !== 'effort') r[what] = what === 'mode' ? out.mode ?? value : value
        // What it says it took, not what was asked for.
        if (what !== 'mode') await level(r)
        // It answers yes to a level it doesn't take.
        if (what === 'effort' && r.effort !== value) return { refused: 'claude', why: 'Claude Code didn’t take that level, so nothing changed.' }
      } catch (error) { return { refused: 'claude', why: error.message.slice(0, 300) } }
    } else {
      r[what] = value
      // What the last session used says nothing about the next.
      if (what === 'model') r.real = undefined
    }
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
    const out = r.thread.findLastIndex(i => i.event === 'signed-out')
    // It couldn't sign in, and has done nothing since.
    const signedOut = r.trouble?.why === 'signed-out' || out >= 0 && !r.thread.slice(out + 1).some(i => ['role', 'tool'].includes(i.kind) || arrived(i) && !i.text.startsWith('/'))
    const status = { off: r.trouble && !['ended', 'declined'].includes(r.trouble.why) ? 'didnt-start' : 'idle', starting: 'starting', idle: 'idle', working: 'working', waiting: 'waiting' }[r.state]
    return { name, title: r.title, assignment: given.assignment ?? 'vacant', since: r.since, status, running: r.state !== 'off', busy: working(r), own: true, ...(['working', 'waiting'].includes(r.state) ? { on: workingOn(r) } : {}), ...(sample ? { offline: true } : {}),
      thread: [...r.thread.filter(i => i.kind === 'role' && !i.writing || i.kind === 'you' && !i.later).slice(-3).map(({ kind, text, at }) => ({ kind, text: text.slice(0, 600), at })),
        ...(signedOut ? [{ kind: 'event', text: 'Claude Code couldn’t sign in', at: r.thread[out]?.at ?? r.since }] : [])] }
  }
  function page(name, since = 0) {
    need(NAME.test(name) && Number.isSafeInteger(since))
    const r = role(name)
    const lines = i => {
      const { last, seq, keys, read, stands, ended, ...shown } = i, card = quiz?.card(i), answers = quiz?.given(i)
      return { ...shown, ...runs.now(i), ...(card ? { card } : {}), ...(answers ? { answers } : {}), ...(i.kind === 'role' && !i.writing && i.text.includes('```') ? { commands: commands(i.text) } : {}) }
    }
    return { rev: revision, name, title: r.title, state: r.state, since: r.since, stopping: !!r.cutting,
      ...(working(r) ? { began: r.turnBegan, heard: r.heard, on: on(r), ...(r.making ? { making: r.making } : {}) } : {}), ...(r.lastTurn ? { ended: r.lastTurn } : {}), sample, project: r.project, works: runs.where(r), name_of_project: r.project && basename(r.project), folder: r.folder,
      git: r.git, direct: !!r.direct, reading: !r.whole && !r.unheard, unheard: !!r.unheard, copy: !!r.folder && r.folder !== r.project, session: !!r.session, trouble: r.trouble, mode: r.mode ?? r.asked.mode, modes: r.modes ?? MODES, model: r.model ?? r.asked.model ?? 'default', models: r.models ?? [], effort: r.effort, real: r.real, version: r.version, commands: r.commands ?? [],
      order: r.thread.map(i => i.id), items: r.thread.filter(i => i.rev > since).map(lines) }
  }
  // `pressed`: the owner pressed Send or Start for this one. Only that can give it a role it doesn't hold.
  async function act(request, win, pressed) {
    need(request && typeof request === 'object' && typeof request.role === 'string' && NAME.test(request.role) && !closed)
    const r = role(request.role), by = pressed ? win : undefined
    if (moving.has(r) && ['open', 'retry', 'send', 'again', 'repeat', 'place', 'new', 'project'].includes(request.action)) return CHANGING
    switch (request.action) {
      // Looking at a conversation never asks for anything: only a press can put a question up.
      case 'open': {
        const read = await gather(r)
        if (r.starting) return { ok: await r.starting }
        return r.project && r.held && !r.child && !r.trouble && read === true ? { ok: await start(r) } : { ok: !!r.child }
      }
      case 'retry': r.trouble = undefined; env = undefined
        if (!await start(r, by)) return { refused: 'start' }
        // What was sent and couldn't go because it hadn't started goes now, in the order it was sent.
        for (const i of r.thread.filter(i => i.stuck === 'not-sent' && i.why === 'start')) again(r, { id: i.id }, by)
        return { ok: true }
      case 'send': return send(r, { text: request.text, pictures: request.pictures, about: request.about, later: request.later, apart: request.apart === true }, by)
      case 'whole': return whole(r, request)
      case 'again': return again(r, request, by)
      case 'repeat': return repeat(r, request, by)
      case 'drop': return drop(r, request)
      case 'undo': return undo(r, request)
      case 'stop': return stop(r)
      // Running a command, and what it may do, is the owner's own press, on that very one.
      case 'run': return pressed ? runs.act(r, request) : { refused: 'state' }
      case 'halt': case 'type': return runs.act(r, request)
      case 'answer': return pressed ? answer(r, request) : { refused: 'state' }
      case 'project': return pick(r, win)
      case 'new': { const out = await renew(r); if (out.ok && r.held) void start(r).catch(() => {}); return out }
      case 'place': return place(r, request.value)
      case 'mode': case 'model': case 'effort': return choose(r, request.action, request.value)
    }
    throw Error('Unavailable')
  }
  async function close() {
    closed = true
    clearTimeout(painting)
    o.roles.stop()
    await runs.close()
    await Promise.all([...roles.values()].map(async r => {
      clearTimeout(r.again)
      if (r.project) save(r)
      await leave(r)
      // One still starting ends itself, and writes nothing after this.
      await Promise.race([r.starting?.catch(() => {}), wait(3000)])
      // Nor is a change that its tools had begun cut short. They have a limit of their own.
      await r.toolsEnd
      // A reply still on its way is found in Claude Code's record next time.
      await Promise.race([r.line, wait(3000)])
    }))
  }
  // The Voyage and step a crew member was working on when it asked, or is on now, from its turn so far. A step is one it said it
  // started and hasn't said it finished. With none, the Voyage is the only one its turn was about: what it was asked
  // about, or changed. Two of them, or one it only read, leave it unsaid.
  function workingOn(r, asked) {
    const started = new Map(), acted = new Set(), named = new Set()
    const turn = asked ? r.thread.slice(0, Math.max(0, r.thread.indexOf(asked))) : r.thread
    for (const { kind, name, input, about, running, error } of turn.slice(Math.max(0, turn.findLastIndex(arrived)))) {
      if (kind === 'you' && about?.kind === 'Voyage') { acted.add(about.id); named.add(about.id) }
      const tool = kind === 'tool' && !running && !error && /^mcp__marlotte__(.+)$/.exec(name)?.[1]
      if (!tool || typeof input?.voyage !== 'string') continue
      const { voyage, step, state } = input, key = JSON.stringify([voyage, step])
      named.add(voyage)
      if (tool !== 'voyage_read') acted.add(voyage)
      if (tool === 'voyage_step' && state === 'running') started.set(key, { voyage, step })
      else if (['voyage_step', 'voyage_report'].includes(tool)) started.delete(key)
    }
    if (started.size) return started.size === 1 ? [...started.values()][0] : {}
    return acted.size === 1 && named.size === 1 ? { voyage: [...acted][0] } : {}
  }
  // What a crew member has asked the owner and hasn't been answered.
  const asking = () => [...roles.values()].flatMap(r => [...r.waiting.values()].map(i =>
    ({ role: r.name, kind: i.name === 'AskUserQuestion' ? 'question' : 'permission', ...workingOn(r, i) })))
  function joinQuiz(given, decided) {
    quiz = given
    rulings = decided
    const mate = role('first-mate')
    // When this record began. Lost, or written by a build without it, it begins again.
    if (!box(mate).since) put(mate, { ...box(mate), since: now().toISOString() })
    // When the first one did, kept apart from it, so what a lost record may have sent can still be shown.
    if (!mate.began) { mate.began = box(mate).since; save(mate) }
    // The window the owner pressed in, the only place starting it can ask them anything.
    const pressed = sender => sender && require('electron').BrowserWindow.fromWebContents(sender)
    const conversation = {
      thread: () => mate.thread,
      asking,
      // Why nothing reaches it now, when that is known.
      trouble: () => mate.trouble?.why ?? (mate.project ? undefined : 'declined'),
      // The keys of what one message in it carries.
      carries: i => carriedBy(mate, i),
      // It can be asked for a quiz whenever it can be written to, as writing starts it. Only a session that
      // came up without the tool says otherwise.
      asks: () => !!(mate.project && o.tools) && (!mate.offered || mate.offered.includes(TOOL)),
      // It waits for the owner's answer before it goes on.
      waiting: () => mate.state === 'waiting',
      working: () => mate.state === 'working',
      // The messages it is on now.
      turn: () => on(mate),
      delivered: () => delivered(mate),
      since: () => box(mate).since,
      began: () => mate.began,
      // Neither of this Mac's records of it was there when the app opened. `forgot` keeps that until the owner has seen it.
      blank: () => mate.blank,
      forgot: gone => { mate.gone = gone ? box(mate).since : undefined; mate.blank = false; save(mate); changed(); return !mate.unsaved },
      // When what was kept before went missing. Known only by what the Engine has from the owner before then.
      gone: () => mate.gone && mate.whole && mate.thread.some(i => i.kind === 'you' && Date.parse(i.at) < Date.parse(mate.gone)) ? mate.gone : undefined,
      // Apart from the message box, whose words are the owner's own.
      // What it is about can have a longer name than a message carries.
      write: async (text, about, keys, sender) => { await settling?.catch(() => {}); const out = await send(mate, { text, about: about && { ...about, name: about.name.slice(0, 500).toWellFormed() }, keys, apart: true }, pressed(sender)); return out.ok === true },
      // The press that carries this answer, once more under its own key.
      again: (key, sender) => { const a = carried(mate).find(a => a.key === key); return !!a && !moving.has(mate) && again(mate, { id: a.message ?? a.press }, pressed(sender)).ok === true },
      // The press that carries this answer never went, and something else goes in its place.
      withdraw: key => { const a = carried(mate).find(a => a.key === key); return !!a && drop(mate, { id: a.press }, true).ok === true },
      // The owner took this back before it went. One in no press yet is kept under a press that was never made.
      leave: key => {
        const a = carried(mate).find(a => a.key === key)
        return a ? drop(mate, { id: a.press }).ok === true : put(mate, { ...box(mate), carried: [...carried(mate), { key, press: randomUUID(), dropped: true }] })
      },
      // This Mac's record couldn't be read, so what was waiting to go is lost.
      lost: () => unread,
      // One that couldn't be read yet, tried again.
      load: () => { if (!mate.whole && !mate.loading) mate.loading = gather(mate).finally(() => { mate.loading = undefined }) },
      changed: () => { for (const i of mate.thread) if (quiz.card(i) || quiz.given(i)) touch(mate, i) },
    }
    quiz?.connect(conversation)
    rulings?.connect(conversation)
  }
  // The message box as it was left, and as it is now. True once it is on disk.
  const typed = {
    read(name) {
      need(NAME.test(name))
      const { text, about, pieces, pictures = [] } = box(role(name))
      const all = pictures.map(p => ({ ...p, src: p.file && shots.read(p.file) })), missing = all.filter(p => !p.src).map(p => p.name)
      return { text, ...(about ? { about } : {}), ...(pieces ? { pieces } : {}), pictures: all.filter(p => p.src), ...(missing.length ? { missing } : {}), ...(unread ? { unread } : {}) }
    },
    keep(name, { text, about, pieces, pictures = [] }) {
      need(NAME.test(name))
      const r = role(name)
      return put(r, { ...beyond(r), ...written(text, pictures, about, pieces) })
    },
    picture: src => shots.keep(src),
  }
  // Keeps what a role has changed in its copy, for the result it is about to report (work.cjs).
  const work = async name => { const r = role(name); return { work: await kept.keep(r.folder, r.project) } }
  const projects = () => [...new Set([...roles.values()].map(r => r.project).filter(Boolean))]
  return { join: joinQuiz, work, projects, typed, seat, page, files: (name, query) => { need(NAME.test(name)); return files(role(name), query) }, act, close,
    busy: () => [...roles.values()].filter(working).map(r => ({ name: r.name })), names: () => [...new Set([...Object.keys(TITLES), ...roles.keys()])] }
}

// Puts the owner's sessions in front of the crew host's page calls. A role they can talk to is this
// session; the Engine's record of who holds the role is unchanged and still shown.
function serve(journal, handle, broadcast, { engine, roles, pagesChanged }) {
  const { BrowserWindow, dialog } = require('electron')
  const own = open({ dir: journal.crew.hostDir, program: journal.crew.own, key: join(journal.home, 'private') }, {
    engine, roles, pagesChanged, tools: claim => require('./tools-main.cjs').session(journal, engine.token(claim)),
    changed: () => { broadcast('crew-changed'); broadcast('own-changed') },
    pick: async win => {
      const out = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], message: 'Choose the folder this Ship’s work is in', buttonLabel: 'Choose' })
      return out.canceled ? undefined : out.filePaths[0]
    },
  })
  handle('own-draft-read', (_, name) => own.typed.read(name))
  handle('own-draft-keep', (_, name, draft) => own.typed.keep(name, draft))
  handle('own-draft-picture', (_, src) => own.typed.picture(src))
  handle('own-page', (_, name, since) => own.page(name, since))
  handle('own-files', (_, name, query) => own.files(name, query))
  handle('own-act', (sender, request, pressed) => own.act(request, BrowserWindow.fromWebContents(sender), pressed === true))
  return { ...own,
    handle(key, fn) {
      if (key === 'crew-read') return handle(key, () => {
        const view = fn()
        const rows = new Map(view.roles.map(r => [r.name, r]))
        return { ...view, state: view.state === 'none' ? 'ready' : view.state, roles: [...new Set([...own.names(), ...rows.keys()])].map(name => own.seat(name, rows.get(name))) }
      })
      if (key === 'crew-act') return handle(key, (sender, request) => ['send', 'stop'].includes(request?.action)
        ? own.act({ action: request.action, role: request.role, text: request.text, apart: true }, BrowserWindow.fromWebContents(sender), true) : fn(sender, request))
      return handle(key, fn)
    } }
}

module.exports = { open, serve, always }
