const { app, BrowserWindow, ipcMain, Menu, session, protocol, dialog } = require('electron')
const { join } = require('node:path')
protocol.registerSchemesAsPrivileged([
  { scheme: 'development', privileges: { standard: true, secure: true } },
])
process.umask(0o077)
const fs = require('node:fs')
const { desktop } = require('./profile.cjs')
const startup = require('./startup.cjs')
const model = require('./model/preferences')
const pkg = require('./package.json')
const { silent, codex } = pkg
// Electron's default data folder for this app is the development profile
// itself. Hold every Chromium path in a private folder until the profile
// is verified, so nothing is written into an unverified profile.
const where = { appData: app.getPath('appData') }
// Without a holding folder nothing can start safely: exit 4 before ready,
// with no notice, since a notice would itself need one.
const hold = () => {
  try {
    return startup.holding(where)
  } catch {
    process.stderr.write(JSON.stringify({ refused: 'unavailable', certainty: 'uncertain' }) + '\n')
    app.exit(4)
    process.exit(4)
  }
}
let holding = hold()
const place = (dir) => ['userData', 'sessionData', 'logs', 'crashDumps'].forEach((name) => app.setPath(name, dir))
place(holding)
// app.exit emits no quit event, so each path releases the folder itself.
const release = () => fs.rmSync(holding, { recursive: true, force: true })
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND')
// decide and recheck return a refusal for every failure; they do not throw.
let decision = startup.decide(pkg, where)
if (decision.ok) {
  place(decision.root)
  release()
  // Exclusive ownership is taken only in a verified profile.
  if (!app.requestSingleInstanceLock()) app.exit(0)
  else {
    decision = startup.recheck(decision, pkg.schema)
    if (decision.ok) {
      if (!silent) app.on('second-instance', () => BrowserWindow.getAllWindows()[0]?.focus())
      app.whenReady().then(() => start(decision.root)).catch(() => app.exit(1))
    } else refuse(decision)
  }
} else refuse(decision)
// Open nothing. Say why, with Quit as the only action. Silent builds
// report the outcome without a window.
function refuse(outcome) {
  // A refusal after the paths moved to the profile moves them back out, so
  // the notice itself writes nothing into the refused profile.
  const previous = holding
  holding = hold()
  place(holding)
  fs.rmSync(previous, { recursive: true, force: true })
  const code = outcome.certainty === 'confirmed' ? 3 : 4
  if (silent) {
    process.stderr.write(JSON.stringify({ refused: outcome.verdict, certainty: outcome.certainty }) + '\n')
    release()
    app.exit(code)
    return
  }
  // Quitting from the menu while the notice is up ends the same way.
  app.on('will-quit', (e) => {
    e.preventDefault()
    release()
    app.exit(code)
  })
  app.whenReady()
    .then(() => dialog.showMessageBox(startup.notice(outcome)))
    .finally(() => {
      release()
      app.exit(code)
    })
}
async function start(root) {
  const port = desktop(root, model)
  const views = new Set()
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
  const trusted = (e) =>
    views.has(e.sender) && e.senderFrame === e.sender.mainFrame && e.senderFrame.url === url
  function handle(key, fn) {
    ipcMain.handle(key, (e, ...args) => {
      if (!trusted(e)) throw Error('unbound view')
      return fn(e.sender, ...args)
    })
  }
  const broadcast = (name, data) => {
    for (const view of views) if (!view.isDestroyed()) view.send(name, data)
  }
  // Enrollment belongs to the host. No renderer-supplied paths or commands.
  const work = require('./package.json').assignment
    ? await require('./assignment.cjs').open(root, port, () => broadcast('turn-changed'))
    : !codex && require('./package.json').main === 'launch.cjs' && require('./example.cjs').open(root, port, () => broadcast('turn-changed'))
  const chat = work ? undefined : require(codex ? './attended.cjs' : './conversation.cjs')(root, port, broadcast)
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
    if (!work) return chat.stop(attempt)
    const {snapshot} = work.view()
    if (!attempt || snapshot.attempt !== attempt || !['accepted','investigating','changed','verifying','blocked'].includes(snapshot.state))
      throw Error('Inactive attempt')
    await work.request('interrupt',{attempt})
  })
  handle('preferences', () => port.preferences.snapshot())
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
    if (!trusted(e)) return
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!silent) win.show()
    else win.rendered = true
  })
  let closing = false
  async function close(list, quit) {
    if (closing) return
    closing = true
    try {
      const ready = await Promise.all(
        list.map((v) => v.executeJavaScript('window.prepareClose()').catch(() => false)),
      )
      if (ready.every(Boolean)) {
        for (const v of list) BrowserWindow.fromWebContents(v)?.destroy()
        if (quit || !views.size) {
          await work?.close?.()
          await chat?.close()
          app.exit(0)
        }
      }
    } catch {
      app.exit(1)
    } finally {
      closing = false
      for (const v of views) v.send('menu', 'resume')
    }
  }
  function windowForDraft() {
    if (views.size >= (codex || work ? 1 : 2) || closing) return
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
        additionalArguments: codex ? ['--single-exchange'] : [],
        session: isolated,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        devTools: false,
        spellcheck: false,
        preload: join(__dirname, 'preload.cjs'),
      },
    })
    const v = win.webContents
    views.add(v)
    v.setWindowOpenHandler(() => ({ action: 'deny' }))
    v.on('will-navigate', (e) => e.preventDefault())
    v.on('will-attach-webview', (e) => e.preventDefault())
    win.on('close', (e) => {
      e.preventDefault()
      void close([v], false)
    })
    v.on('destroyed', () => views.delete(v))
    win.loadURL(url)
    return win
  }
  function menu() {
    const p = port.preferences.snapshot().profile
    const value = (id) => model.inspect(p, id, 'device').effective
    const action = (label, key, id) => ({
      label,
      accelerator: key,
      click: () => BrowserWindow.getFocusedWindow()?.webContents.send('menu', id),
    })
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        {
          label: app.name,
          submenu: [action(value('word.settings'), 'Cmd+,', 'settings'), { role: 'quit' }],
        },
        {
          label: 'File',
          submenu: [
            { label: 'New Window', accelerator: 'Cmd+N', click: windowForDraft },
            { role: 'close' },
          ],
        },
        { role: 'editMenu' },
        {
          label: 'View',
          submenu: model.commands.map((id) =>
            action(
              value('word.' + model.catalog[id].label),
              'Cmd+' + (value(id) === '+' ? 'Plus' : value(id)),
              id,
            ),
          ),
        },
      ]),
    )
  }
  app.on('before-quit', (e) => {
    e.preventDefault()
    void close([...views], true)
  })
  app.on('window-all-closed', () => {
    if (!closing) void Promise.resolve(work?.close?.() ?? chat?.close()).then(() => app.exit(0), () => app.exit(1))
  })
  if (!silent)
    app.on('activate', () => {
      if (!views.size) windowForDraft()
    })
  menu()
  windowForDraft()
}
