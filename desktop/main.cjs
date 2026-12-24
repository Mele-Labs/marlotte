const { app, BrowserWindow, ipcMain, Menu, session, protocol, dialog, shell, utilityProcess } = require('electron')
const { join } = require('node:path')

process.umask(0o077)
const { desktop } = require('./profile.cjs')
const startup = require('./startup.cjs')
const { editMenu } = require('./edit-menu.cjs')
const { followLink } = require('./page-link.cjs')
const model = require('./model/preferences')
const pkg = require('./package.json')
const { reports, history } = require('./reports.cjs')
const { deck } = require('./deck.cjs')
const { silent, codex } = pkg
// Opened from the Dock, with a folder, an Engine and updates of its own. `mine` is what that gave once it is open.
let installed, mine, logFile
// The small window until the first one is up. AGAIN is how Try again opens the app.
let small; const AGAIN = '--again'
if (pkg.installed) installed = require('./installed.cjs')
const build = !!installed || Object.hasOwn(pkg,'buildPlan')
const rehearsal = pkg.main === 'journey-test.cjs'
const journey = build || rehearsal
if (!installed && (build || pkg.main === 'build-test.cjs')) {
  if (pkg.buildPlan?.version !== 1 || pkg.profile !== 'test' || pkg.folder !== 'test' ||
      pkg.assignment || pkg.development || codex || pkg.schema !== 1 ||
      !startup.disposableBase.test(pkg.base) ||
      !((pkg.main === 'build-test.cjs' && silent === true) ||
        (pkg.main === 'main.cjs' && silent === false && process.argv.includes('--build-marlotte'))))
    process.exit(2)
}
if (rehearsal || Object.hasOwn(pkg, 'voyage')) {
  if (!rehearsal || build || pkg.voyage?.version !== 1 || pkg.profile !== 'test' || pkg.folder !== 'test' ||
      silent !== true || pkg.assignment || pkg.development || codex || pkg.schema !== 1 ||
      !/^\/private\/tmp\/d21-[\w-]+$/.test(pkg.base)) process.exit(2)
}
protocol.registerSchemesAsPrivileged([
  { scheme: 'development', privileges: { standard: true, secure: true } },
  ...(rehearsal || (build && pkg.buildPlan?.review) ? [{scheme:'artifact', privileges:{standard:true, secure:true}}] : []),
])
// Electron's default data folder for this app is the development profile
// itself. startup.launch holds every Chromium path in a private folder until
// the profile is verified and owned, so nothing is written into an
// unverified profile. It returns a refusal for every failure; it does not throw.
const where = { appData: app.getPath('appData') }
const place = (dir) => ['userData', 'sessionData', 'logs', 'crashDumps'].forEach((name) => app.setPath(name, dir))
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND')
const plan = installed ? installed.begin(pkg, { where, paths: place, lock: () => app.requestSingleInstanceLock() }) : startup.launch({
  pkg,
  where,
  paths: place,
  lock: () => app.requestSingleInstanceLock(),
  unlock: () => app.releaseSingleInstanceLock(),
})
if (plan.action === 'exit') {
  // No safe folder for Chromium, or another instance owns the profile.
  if (plan.diagnostic) process.stderr.write(JSON.stringify(plan.diagnostic) + '\n')
  plan.cleanup()
  app.exit(plan.code)
  process.exit(plan.code)
} else if (plan.action === 'busy') {
  // Another Marlotte has this folder, from here or from another copy of the app, and it comes forward. Or an update
  // was put back, and that build is opening.
  plan.cleanup()
  app.exit(0)
  process.exit(0)
} else if (plan.action === 'back') {
  require('./putting-back.cjs').show({ ahead: plan.ahead, silent, settle: plan.settle, failed }).then(code => { plan.cleanup(); app.exit(code) })
} else if (plan.action === 'problem') {
  app.whenReady().then(() => failed(plan.error, true)).catch(() => {}).then(again => { plan.cleanup(); shut(again) })
} else if (plan.action === 'open') {
  plan.cleanup()
  if (!silent) app.on('second-instance', () => BrowserWindow.getAllWindows()[0]?.show())
  app.whenReady().then(() => { if (installed) opens(plan.root); return start(plan.root) }).catch(async (error) => {
    const again = await failed(error)
    await mine?.stop()
    shut(again)
  })
} else refuse(plan.outcome)
async function failed(error, asks) {
  const reason = why('Marlotte did not open', error)
  if (small) return small.failed(error, logFile !== undefined && join(pkg.installed.base, 'log'))
  const { again, ...said } = installed ? require('./opening.cjs').box(error, reason, asks && installed.goes()) : { message: 'Marlotte couldn’t open', detail: reason }
  const { response } = silent ? {} : await dialog.showMessageBox({ type: 'error', buttons: asks ? ['Quit', again] : ['Quit'], defaultId: asks ? 1 : 0, cancelId: 0, ...said }).catch(() => ({}))
  return response === 1
}
function opens(root) {
  small = require('./opening.cjs').opening({ silent, now: process.argv.includes(AGAIN), root, leave: installed.leave, goes: installed.goes() })
}
// A new start waits until this one has ended, so the folder is free.
function shut(again) {
  if (again) app.relaunch({ args: [...process.argv.slice(1).filter(arg => arg !== AGAIN), AGAIN] })
  app.exit(1)
}
// Before the app closes itself on an error, the whole reason goes to stderr, which
// scripts/try-marlotte keeps as its log. Written at once: exit waits for nothing.
function why(what, error) {
  const all = []
  for (let e = error; e && all.length < 5; e = e.cause) all.push(e.stack ?? (typeof e === 'string' ? e : JSON.stringify(e)))
  note(what + ': ' + all.join('\nBecause: '))
  return String(error?.message ?? error)
}
// An app opened from the Dock has no Terminal to say it in, so it keeps a file, once it has a folder to keep it in.
function note(line) {
  const fs = require('node:fs')
  try {
    if (installed && ['open', 'back'].includes(plan.action) && logFile === undefined) {
      const file = join(pkg.installed.base, 'log')
      const { O_WRONLY, O_CREAT, O_APPEND, O_TRUNC, O_NOFOLLOW } = fs.constants
      logFile = fs.openSync(file, O_WRONLY | O_CREAT | O_NOFOLLOW | ((fs.lstatSync(file, { throwIfNoEntry: false })?.size ?? 0) > 1 << 20 ? O_TRUNC : O_APPEND), 0o600)
    }
    fs.writeSync(logFile ?? 2, (installed ? new Date().toISOString() + ' ' : '') + line + '\n')
  } catch { /* nobody reads it */ }
}
// Open nothing. Say why, with Quit as the only action. Silent builds
// report the outcome without a window. Chromium's paths are already in
// the holding folder, never in the refused profile. app.exit emits no quit
// event, so each exit path cleans up itself. Cleanup removes only holding
// folders this process created and can still verify.
function refuse(outcome) {
  const code = outcome.certainty === 'confirmed' ? 3 : 4
  const finish = () => {
    plan.cleanup()
    app.exit(code)
  }
  if (silent) {
    process.stderr.write(JSON.stringify({ refused: outcome.verdict, certainty: outcome.certainty }) + '\n')
    finish()
    return
  }
  // Quitting from the menu while the notice is up ends the same way.
  app.on('will-quit', (e) => {
    e.preventDefault()
    finish()
  })
  app.whenReady()
    .then(() => dialog.showMessageBox(startup.notice(outcome)))
    .finally(finish)
}
// The menu for where the owner writes.
async function editing(win, v, params, notes) {
  if (!params.isEditable) return
  const turns = await v.executeJavaScript('window.turnsInto()').catch(() => [])
  const [asks, comments] = await v.executeJavaScript('[window.canDiscuss(), window.canComment()]').catch(() => [])
  if (win.isDestroyed()) return
  Menu.buildFromTemplate(editMenu(params, turns, {
    replace: (word) => v.replaceMisspelling(word),
    lookUp: () => v.showDefinitionForSelection(),
    turn: (kind) => v.send('menu', 'turn:' + kind),
    ...(asks === true ? { discuss: () => v.send('menu', 'discuss') } : {}),
    ...(comments === true ? { comment: () => v.send('menu', 'comment') } : {}),
    ...(notes ? { note: () => v.send('menu', 'here:note') } : {}),
    deck: () => v.send('menu', 'here:deck'),
  })).popup({ window: win })
}
async function start(root) {
  const views = new Set()
  if (installed) mine = await installed.open(pkg, {
    fork: file => utilityProcess.fork(file, [], { serviceName: 'Marlotte Keeper', env: { PATH: '/usr/bin:/bin' }, stdio: 'ignore' }), say: note,
    tell: ({ title, message }) => { note(title + ' ' + message); if (!silent && small.over) void dialog.showMessageBox({ type: 'error', buttons: ['OK'], message: title, detail: message }).catch(() => {}) },
    gone: () => { for (const v of views) v.send('menu', 'lost') }, doing: small.waits,
  })
  const port = desktop(root, model)
  const url = 'development://local/index.html'
  const isolated = session.fromPartition('local')
  isolated.setPermissionRequestHandler((wc, p, cb) => cb(false))
  isolated.setPermissionCheckHandler(() => false)
  isolated.on('will-download', (e) => e.preventDefault())
  const files = new Set(
    ['index.html', 'page.js', 'theme.css'].map((n) => 'development://local/' + n),
  )
  isolated.protocol.handle('development', (req) => {
    if (!files.has(req.url) || req.method !== 'GET') return new Response(null, { status: 403 })
    const name = new URL(req.url).pathname.slice(1)
    const type = {
      'index.html': 'text/html',
      'page.js': 'text/javascript',
      'theme.css': 'text/css',
    }[name]
    return new Response(require('node:fs').readFileSync(join(__dirname, name)), {
      headers: { 'Content-Type': type + '; charset=utf-8' },
    })
  })
  isolated.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !files.has(d.url) }))
  const log = history()
  const trusted = (e) =>
    views.has(e.sender) && e.senderFrame === e.sender.mainFrame && e.senderFrame.url === url
  function handle(key, fn) {
    ipcMain.handle(key, (e, ...args) => {
      if (!trusted(e)) throw Error('unbound view')
      // Below Deck reads all the time while it is open, and would crowd out what happened.
      return key.startsWith('deck-') ? fn(e.sender, ...args) : log.traced(key, () => fn(e.sender, ...args))
    })
  }
  // The preload asks only for the link under a real press in a Page.
  handle('page-link', (_, address) => !!crewHost?.hasPages && followLink(address, url => shell.openExternal(url)))
  const broadcast = (name, data) => {
    log.note('window told ' + name)
    if (['voyage-changed', 'own-changed'].includes(name)) attention?.look()
    for (const view of views) if (!view.isDestroyed()) view.send(name, data)
  }
  // Enrollment belongs to the host. No renderer-supplied paths or commands.
  const journal = pkg.buildPlan?.journal
  let presses
  const below = deck({ presses: () => presses, engine: journal && require('./journal.cjs').reader(journal), engineHome: journal?.home, hostDir: journal?.crew?.hostDir, log,
    app: { build: pkg.pin, profile: pkg.profile, pid: process.pid, runtime: process.versions.electron, engineHome: journal?.home ?? null, folder: root } })
  for (const [name, fn] of Object.entries(below)) handle('deck-' + name, fn)
  let crewHost, dialogue, externalDialogue, attention
  if (journal) {
    try {
      // Compiled in by the packager. Null means a build without the native bridge.
      // Read before the crew check, so a build with pins cannot open without its crew.
      const pins = mine ? mine.pins : require('./crew-pins.cjs')
      if (pkg.dialogueBundle !== undefined) {
        if (!app.isPackaged || silent) throw Error('Packaged dialogue required')
        dialogue = require('./packaged-dialogue.cjs').open(pkg,pins)
        externalDialogue = dialogue.storage
      } else if (pkg.statusBundle !== undefined) {
        const resources = join(pkg.base,'real','Marlotte Development.app','Contents','Resources')
        if (pkg.statusBundle !== 1 || !app.isPackaged || pkg.main !== 'main.cjs' || silent ||
            pkg.slot !== 'real' || pkg.profile !== 'test' || process.resourcesPath !== resources ||
            __dirname !== join(resources,'app.asar') || pins !== null || !journal.statusShip ||
            journal.cli !== join(pkg.base,'real','marlotte') || !journal.voyage || !journal.repo ||
            Object.keys(journal).sort().join(' ') !== 'cli cliHash home repo statusShip voyage')
          throw Error('Read-only test package required')
      } else if (journal.statusShip !== undefined && (app.isPackaged || pins !== null))
        throw Error('Status inspection requires a disposable source stage')
      if (journal.pilot && (app.isPackaged || pins !== null || journal.crew || journal.state ||
          journal.home !== join(pkg.base,'home') || journal.repo !== join(pkg.base,'repo')))
        throw Error('Offline sample requires a disposable review stage')
      if (!dialogue && pins !== null) {
        if (!app.isPackaged || __dirname !== join(process.resourcesPath, 'app.asar')) throw Error('Packaged desktop required')
        require('./crew-runtime.cjs').supplyOffline(pins)
      }
      if (Object.hasOwn(journal,'dialogueFixture')) {
        // Only the silent test entry supplies this adapter. Never fall through
        // to the launcher or enable a second reader on a status window.
        if (app.isPackaged || pins !== null || !silent || pkg.main !== 'build-test.cjs' ||
            journal.dialogueFixture !== true || journal.crew || journal.pilot || journal.state ||
            journal.statusShip !== undefined || journal.visuals || journal.voyage !== 'review' ||
            !/^\/private\/tmp\/d21-crew-[\w-]+$/.test(pkg.base) ||
            __dirname !== join(pkg.base,'stage','src') || journal.home !== join(pkg.base,journal.nativeFixture===true?'fixture':'home') ||
            journal.repo !== join(pkg.base,'repo') || journal.cli !== join(pkg.base,'stage','marlotte'))
          throw Error('Disposable dialogue stage required')
        dialogue = require('./dialogue-rehearsal.cjs')
        externalDialogue = dialogue.enroll(journal)
        journal.statusShip = externalDialogue.ship
      } else if (journal.crew) {
        require('./crew-state.cjs').verify({ ...journal.crew, home: journal.home, repo: journal.repo, state: journal.state })
        crewHost = await require('./crew-runtime.cjs').serve(journal, handle, broadcast, () => closing.confirm(), key => voyage?.pinMessage(key))
        small?.waits('crew', () => crewHost.close())
      }
    } catch (error) {
      if (small) throw error
      why('Marlotte did not open', error)
      if (!silent) await dialog.showMessageBox(pkg.statusBundle === 1
        ? {type:'error',buttons:['Quit'],message:'Marlotte couldn’t verify this read-only development build.'}
        : require('./crew-startup.cjs').refusal(error))
      app.exit(1)
      return
    }
  }
  // Notes and reports are the Engine's, so there are none without a way to it.
  if (crewHost?.reports) {
    const feedback = reports({
      store: crewHost.reports, log, engineHome: journal.home, parts: require('./parts.json'), build: { version: app.getVersion(), channel: pkg.profile, commit: pkg.pin },
      // The window as it looks now, no larger than it needs to be read.
      async capture(sender) {
        const picture = await sender.capturePage()
        if (picture.isEmpty()) return null
        return (picture.getSize().width > 1600 ? picture.resize({ width: 1600, quality: 'best' }) : picture).toJPEG(84)
      },
    })
    for (const [name, fn] of Object.entries(feedback)) handle('report-' + name, fn)
    crewHost.reports.watch(() => broadcast('reports-changed'))
  }
  const voyage = pkg.buildPlan?.journal ? await require('./journal.cjs').open(pkg, handle, broadcast,
    { openPath: path => shell.openPath(path), ...(externalDialogue ? {externalDialogue} : journal.pilot ? { evidence: require('./pilot-evidence.cjs').evidence, reopenSample: require('./pilot-menu.cjs').reopenSample } : {}) })
    : pkg.buildPlan?.operator ? await require('./operator.cjs').open(pkg, handle, broadcast)
    : build ? await require('./build.cjs').open(pkg, handle, broadcast)
    : rehearsal ? await require('./inspection.cjs').open(pkg, handle, broadcast) : undefined
  presses = voyage?.sitting
  crewHost?.join?.(voyage?.quiz, voyage?.rulings)
  if (crewHost?.projects) voyage?.joinWork?.(crewHost.projects)
  // The one list, where this app can take the owner's answers and has every conversation. Another would miss what its crew asks.
  if (voyage?.sitting && crewHost?.hasOwn) attention = require('./attention.cjs').serve({ silent, front: () => !!BrowserWindow.getFocusedWindow(), win: () => BrowserWindow.getAllWindows()[0], reveal, journal: voyage.attention, own: crewHost, record: port.attention, handle, broadcast })
  // What a session's Marlotte tools ask of the open app (tools-server.cjs).
  const stopTools = journal?.crew && voyage ? require('./tools-main.cjs').serve(journal, voyage, crewHost?.work) : undefined
  if (dialogue) {
    try {
      crewHost = await require('./voyage-dialogue-host.cjs').serveDialogue({
        target:await dialogue.target(externalDialogue, voyage),
        handle, pinDialogue:voyage.pinDialogue, changed:()=>broadcast('crew-changed'),
        accepts:sender=>views.has(sender) && !sender.isDestroyed() && sender.getURL()===url,
        subscribe:dialogue.subscribe, window:dialogue.focus
      })
      dialogue.attach?.(crewHost.proposal)
    } catch (error) {
      if (silent) throw error
      why('Marlotte did not open', error)
      await dialog.showMessageBox({type:'error',buttons:['Quit'],
        message:'Marlotte couldn’t open this crew conversation.',
        detail:'Check that the Voyage is open and the selected crew member is connected. No message was sent.'})
      app.exit(1)
      return
    }
  }
  const work = require('./package.json').assignment
    ? await require('./assignment.cjs').open(root, port, () => broadcast('turn-changed'))
    : !codex && require('./package.json').main === 'launch.cjs' && require('./example.cjs').open(root, port, () => broadcast('turn-changed'))
  const chat = work || voyage ? undefined : require(codex ? './attended.cjs' : './conversation.cjs')(root, port, broadcast)
  function projection() {
    const current = work && work.view()
    if (!current) return undefined
    const {profile,problem} = port.draft.snapshot()
    const {snapshot:s}=current
    const [first]=s.instructions
    const prior=profile.outgoing
    if (prior && !problem && first) {
      const intent='desktop-'+prior.revision
      if (s.instructions.length===1 && first.state==='completed' && first.revision===prior.revision &&
          first.intent===intent && prior.source.text===first.body && first.body===s.objective && s.state==='review' &&
          s.verification==='passed' && s.usage.attempts===1 && work.followUp)
        current.followUp=true
    }
    return current
  }
  handle('turn-history', async () => {
    await work?.refresh?.()
    return {history:chat?.history ?? port.history, ship:port.ship, work:projection(), connection:await chat?.connection}
  })
  handle('displayed', () => chat?.display?.())
  handle('turn-read', () => chat?.read())
  // A persisted copy alone cannot authorize a send, even on restart.
  let capture
  handle('turn-send', async (sender, text, revision) => {
    if (journey) return false
    if (capture?.sender !== sender || capture.revision !== revision) return false
    const {kind:captureKind,enrollment,text:source}=capture
    capture = undefined
    if (text !== source) return false
    if (work) {
      const {profile,problem} = port.draft.snapshot()
      const {snapshot,prerequisite} = work.view()
      if (JSON.stringify(snapshot)!==enrollment) return false
      const following=work.followUp && snapshot.state==='review' && snapshot.verification==='passed' &&
        snapshot.usage.attempts===1 && captureKind==='follow'
      if (!Number.isSafeInteger(revision) || revision<=0 || !work.allows(text) || problem || prerequisite || (!following && (snapshot.state !== 'idle' || captureKind!=='first')) || snapshot.ship !== port.ship.id ||
          profile.outgoing?.revision !== revision || profile.outgoing.source.text !== text) return false
      const intent = 'desktop-' + revision
      await work.request('submit', {intent,body:text})
      return false // Assignment evidence comes only from the enrolled snapshot.
    }
    return chat.submit(text, revision)
  })
  handle('turn-stop', async (_, attempt) => {
    if (journey) throw Error('Unavailable')
    if (!work) return chat.stop(attempt)
    const {snapshot} = work.view()
    if (!attempt || snapshot.attempt !== attempt || !['accepted','investigating','changed','verifying','blocked'].includes(snapshot.state))
      throw Error('Inactive attempt')
    await work.request('interrupt',{attempt})
  })
  handle('preferences', () => port.preferences.snapshot())
  handle('sections', () => port.sections.read())
  handle('sidebar', () => port.sidebar.read())
  handle('sidebar-unread', () => port.sidebar.unread())
  handle('sidebar-save', (sender, text) => {
    const ok = port.sidebar.save(text)
    if (ok) for (const v of views) if (v !== sender) v.send('sidebar-changed', text)
    return ok
  })
  handle('blocks', () => port.blocks.read())
  handle('blocks-unread', () => port.blocks.unread())
  handle('blocks-save', (sender, text) => {
    const ok = port.blocks.save(text)
    if (ok) for (const v of views) if (v !== sender) v.send('blocks-changed', text)
    return ok
  })
  handle('away', () => port.away.read())
  handle('away-save', (sender, text) => {
    const ok = port.away.save(text)
    if (ok) for (const v of views) if (v !== sender) v.send('away-changed', text)
    return ok
  })
  handle('beside', () => port.beside.read())
  handle('beside-save', (sender, width) => {
    const ok = port.beside.save(width)
    if (ok) for (const v of views) if (v !== sender) v.send('beside-changed', width)
    return ok
  })
  handle('draft', () => port.draft.snapshot())
  handle('commit', (sender, n, edit) => {
    const r = port.preferences.save(n, edit)
    if (!r.problem) {
      menu()
      for (const v of views) v.send('changed', r.profile)
    }
    return r
  })
  handle('save', (sender, data, source) => {
    const { profile } = port.draft.snapshot()
    // Only the writer can rotate a draft into the retained source slot.
    // Ordinary edits and cursor changes never manufacture or erase that slot.
    let kind='first', enrollment
    delete data.outgoing
    if (source !== undefined) {
      const prior = profile.outgoing
      const task = projection()
      if (task) enrollment=JSON.stringify(task.snapshot)
      if (task?.followUp) kind='follow'
      if (work && (!task || !work.allows(source) || task.prerequisite || task.snapshot.ship !== port.ship.id || (!task.followUp && (task.snapshot.state !== 'idle' || prior)) || typeof source !== 'string' || !source.isWellFormed() || Buffer.byteLength(source)>4096))
        return {profile,problem:'stale'}
      const view = chat?.read()
      if ((!work && !view?.available) || typeof source !== 'string' || !/[^\s\x85]/.test(source))
        return { profile, problem: 'stale' }
      const last = view?.local?.request
      if (profile.place !== 'conversations' || data.place !== profile.place ||
          data.revision !== profile.revision || source !== profile.conversations.text ||
          (!task?.followUp && prior && (prior.revision !== last?.revision || prior.source.text !== last.text)))
        return { profile, problem: 'stale' }
      data.outgoing = { revision: profile.revision, source: profile.conversations }
    } else if (profile.outgoing) {
      if (data.revision === profile.outgoing.revision &&
          data.conversations.text === profile.outgoing.source.text &&
          data.place === profile.place && data.home.text === profile.home.text)
        return { profile, superseded: true }
      data.outgoing = profile.outgoing
    }
    const r = port.draft.save(data.revision, data)
    if (!r.problem) {
      if (source !== undefined) capture = { sender, text: source, revision: data.revision, kind, enrollment }
      for (const v of views) if (v !== sender) v.send('saved', r.profile)
    }
    return r
  })
  ipcMain.on('ready', (e) => {
    if (!trusted(e) || small?.left) return
    closing.shown(e.sender, (win) => {
      if (!silent) (small ?? win).show(win)
      else win.rendered = true
      small?.up()
      up ??= mine?.up().catch((error) => why('The new build was not confirmed', error))
    })
  })
  function reveal(win) { if (win && !silent) { win.show(); app.focus({ steal: true }) } }
  let up
  const unkept = async (list) => (await Promise.all(list.map((v) => v.isDestroyed() ? false : v.executeJavaScript('window.unkept()').catch(() => false)))).filter(Boolean)
  const update = mine && require('./updates.cjs').serve({ installed: mine, say: note, handle, broadcast, front: () => app.isActive(), away: () => ![...views].some((v) => BrowserWindow.fromWebContents(v)?.isVisible()),
    held: async () => ({ crew: (crewHost?.busy() ?? []).map((role) => role.name), words: (await unkept([...views])).length > 0 }), quit: (still) => closing.close([...views], true, true, still), relaunch: () => app.relaunch() })
  // Nothing writes any more: the Engine stops, the last copy is made, and an update that waits goes on.
  const end = mine && (async () => { await mine.stop(); await update.go() })
  const closing = require('./closing.cjs').closer({
    app, views, windowOf: (v) => BrowserWindow.fromWebContents(v), crew: crewHost, attention, voyage, work, chat, why, note, reveal, end,
  })
  // Words that can't be kept stop a quit. Only the owner, asked here, can leave them behind.
  async function close(list, quit) {
    if (closing.closing || await closing.close(list, quit) || crewHost?.busy().length) return
    const left = await unkept(list)
    if (!left.length) return
    // Only how something is arranged, when no words are at stake.
    const words = left.some(u => !Array.isArray(u)), arranged = [...new Set(left.flatMap(u => Array.isArray(u) ? u : []))]
    const { response } = await dialog.showMessageBox({ type: 'warning', buttons: ['Cancel', 'Quit'], defaultId: 0, cancelId: 0,
      message: words ? 'Quit without your latest words?' : `Quit without saving how you arranged ${new Intl.ListFormat('en').format(arranged)}?`,
      detail: words ? 'Marlotte can’t save them. Copy them out first, or they are lost.' : 'What isn’t saved opens as it was saved last.' })
    if (response !== 1) return
    attention?.close()
    await Promise.allSettled([crewHost?.close(), voyage?.close()])
    await end?.()
    app.exit(0)
  }
  // Asked to stop from outside: the same quit, but it never asks and never forces.
  process.on('SIGTERM', () => small?.over === false ? app.quit() : void closing.outside())
  // scripts/try-marlotte says that the folder a disposable build saves in is gone.
  if (pkg.base) process.on('SIGUSR2', () => { for (const v of views) v.send('menu', 'lost') })
  // Pages drafts rely on one window: see ONE WINDOW ONLY in pages-main.cjs before raising this.
  const windows = codex || work || journey ? 1 : 2
  function windowForDraft() {
    if (views.size >= windows || closing.closing || small?.left) return
    const win = new BrowserWindow({
      show: false,
      focusable: !silent,
      paintWhenInitiallyHidden: true,
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 15, y: 19 },
      width: 1180,
      height: 800,
      minWidth: 360,
      minHeight: 420,
      webPreferences: {
        additionalArguments: pkg.buildPlan?.journal ? [...(mine ? ['--updates'] : []), '--operator-view', '--journal-view', ...(crewHost ? [] : ['--journal-only']), ...(journal?.statusShip ? ['--crew-status'] : []), ...(crewHost?.hasStructure ? ['--crew-structure'] : []), ...(crewHost?.hasPages ? ['--pages'] : []), ...(crewHost?.hasLayouts ? ['--layouts'] : []), ...(crewHost?.hasOwn ? ['--own-sessions'] : []), ...(attention ? ['--attention'] : []), ...(crewHost?.reports ? ['--reports'] : [])] : pkg.buildPlan?.operator ? ['--operator-view', ...(pkg.buildPlan.operator.control ? ['--operator-control'] : [])] : build ? ['--build-plan'] : rehearsal ? ['--offline-voyage'] : codex ? ['--single-exchange'] : [],
        session: isolated,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        devTools: false,
        // The Mac's own checker. It asks no server.
        spellcheck: !!crewHost?.hasPages,
        preload: join(__dirname, 'preload.cjs'),
      },
    })
    const v = win.webContents
    views.add(v)
    v.on('console-message', ({ level, message }) => { if (['warning', 'error'].includes(level)) log.note(`window ${level}: ${message}`) })
    v.on('render-process-gone', (_, { reason }) => log.note('window stopped: ' + reason))
    if (dialogue) {
      const stop = () => { void crewHost.close() }
      v.once('did-start-navigation', () => v.once('did-start-navigation',stop))
      v.once('render-process-gone',stop)
      v.once('destroyed',stop)
      win.on('focus',()=>dialogue.focus.emit('focus'))
    }
    if (voyage) {
      for (const event of ['did-start-navigation', 'render-process-gone', 'destroyed'])
        v.on(event, voyage.dismiss)
    }
    v.setWindowOpenHandler(() => ({ action: 'deny' }))
    v.on('will-navigate', (e) => e.preventDefault())
    v.on('will-attach-webview', (e) => e.preventDefault())
    v.on('context-menu', (_, params) => editing(win, v, params, crewHost?.reports))
    win.on('close', (e) => {
      e.preventDefault()
      if (views.size === 1 && attention?.hide(win)) return void update?.window()
      void close([v], false)
    })
    v.on('destroyed', () => views.delete(v))
    if (update) for (const moved of ['show', 'hide']) win.on(moved, () => void update.window())
    win.loadURL(url)
    return win
  }
  const pilot = journal?.pilot ? require('./pilot-menu.cjs').menu(voyage, win =>
    !closing.closing && !win.isDestroyed() && views.has(win.webContents) &&
    win.webContents.getURL() === url && BrowserWindow.getFocusedWindow() === win, dialog) : undefined
  function menu() {
    const p = port.preferences.snapshot().profile
    const value = (id) => model.inspect(p, id, 'device').effective
    // The desktop renames nothing yet, so a menu says each name as it was written.
    const name = id => model.catalog['word.' + id].initial
    const action = (label, key, id) => ({
      label,
      accelerator: key,
      click: () => BrowserWindow.getFocusedWindow()?.webContents.send('menu', id),
    })
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        {
          label: app.name,
          submenu: [...(mine ? [{ label: 'Check for Updates', click: () => { const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.fromWebContents([...views][0]); reveal(win); win.webContents.send('menu', 'do:updates') } }] : []), action(name('settings'), 'Cmd+,', 'settings'), { role: 'quit' }],
        },
        {
          label: 'File',
          submenu: [
            // Left out where the app keeps to one window.
            ...(windows > 1 ? [{ label: 'New Window', accelerator: 'Cmd+N', click: windowForDraft }] : []),
            { role: 'close' },
          ],
        },
        // A Page keeps its own undo, which the native one knows nothing of, so the window is asked.
        crewHost?.hasPages ? {
          label: 'Edit',
          submenu: [action('Undo', 'Cmd+Z', 'undo'), action('Redo', 'Shift+Cmd+Z', 'redo'), { type: 'separator' },
            ...['cut', 'copy', 'paste', 'pasteAndMatchStyle', 'delete', 'selectAll'].map(role => ({ role })), { type: 'separator' },
            { label: 'Speech', submenu: [{ role: 'startSpeaking' }, { role: 'stopSpeaking' }] }],
        } : { role: 'editMenu' },
        ...(pilot ? [pilot] : []),
        ...(crewHost?.menu ? [crewHost.menu(() => {
          const win = BrowserWindow.getFocusedWindow()
          if (!closing.closing && win && views.has(win.webContents) && win.webContents.getURL() === url) return win
        }, () => voyage?.reviewVoyage?.())] : []),
        {
          label: 'View',
          submenu: model.commands.map((id) =>
            action(
              name(model.catalog[id].label),
              (value(id).startsWith('⇧') ? 'Shift+Cmd+' : 'Cmd+') + value(id).replace('⇧', '').replace('+', 'Plus'),
              id,
            ),
          ),
        },
        { role: 'help', submenu: [...(crewHost?.reports ? [action('Report an Issue', 'Shift+Cmd+R', 'do:report'), action('Leave Notes', 'Alt+Cmd+N', 'do:note'),
          { type: 'separator' }, action('Notes and Reports', undefined, 'do:feedback')] : []), action('Below Deck', 'Alt+Cmd+I', 'do:deck')] },
      ]),
    )
  }
  if (stopTools) app.on('quit', stopTools)
  app.on('before-quit', (e) => {
    e.preventDefault()
    if (small?.over !== false) void close([...views], true)
  })
  app.on('window-all-closed', () => {
    if (!closing.closing) void Promise.all([attention?.close(), crewHost?.close(), voyage?.close() ?? work?.close?.() ?? chat?.close()]).then(() => end?.()).then(() => app.exit(0), (error) => { why('Marlotte did not close cleanly', error); app.exit(1) })
  })
  if (!silent)
    app.on('activate', () => {
      if (!views.size) windowForDraft()
      else if (![...views].some(v => BrowserWindow.fromWebContents(v)?.isVisible())) reveal(BrowserWindow.getAllWindows()[0])
    })
  menu()
  small?.waits('window', () => Promise.allSettled([crewHost?.close(), voyage?.close()]))
  windowForDraft()
}
