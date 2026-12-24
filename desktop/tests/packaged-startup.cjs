'use strict'
// The real packager and the real main.cjs, from an enrolled Ship to its window, in Node.
// Stand-ins: Electron, the Electron archive and its signing, the native bridge, the
// Engine CLI and the claude binary. Nothing is signed, launched, installed or called.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const { spawnSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { enroll } = require('./fixture-enroll.cjs')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const repoRoot = join(__dirname, '../..')

const root = fs.mkdtempSync('/private/tmp/d21-packaged-')
test.after(() => fs.rmSync(root, { recursive: true, force: true }))
const dir = path => { fs.mkdirSync(join(root, path), { recursive: true, mode: 0o700 }); return join(root, path) }
const file = (path, body, mode = 0o600) => { fs.writeFileSync(join(root, path), body, { mode }); return join(root, path) }

const home = dir('Fixture/Fleet'), repo = dir('repo'), ship = 'demo'
dir('Fixture/Fleet.crew-hosts/demo')
dir('Fixture/Fleet.crew-worktrees/demo')
const cli = file('cli', '#!/bin/sh\nexit 2\n', 0o700)
const claude = file('claude', '#!/bin/sh\nexit 3\n', 0o700)
enroll({ home, repo, ship })

// Enrolled for one Ship, as the native service is. It records each scope it is asked about.
dir('native')
const bridge = file('native/crew_bridge.node', `
const enrolled = ${JSON.stringify([ship, home, home + '.crew-hosts/demo', repo, home + '.crew-worktrees/demo'])}
const none = () => { throw Error('not in this test') }
Object.assign(exports, (${require('./fixture-addon.cjs').fixture.toString()})())
if (process.env.FAKE_MISSING_METHOD) delete exports.ThreadEndpoint.prototype.readPage
exports.takeDesktop = () => {
  globalThis.record.taken = (globalThis.record.taken ?? 0) + 1
  return {
    matches: (...scope) => { globalThis.record.scope = scope; return JSON.stringify(scope) === JSON.stringify(enrolled) },
    checkDesktop: async () => { if (process.env.FAKE_ENGINE === 'down') throw Error('down'); return true },
    pendingDecisions: async () => [],
    prepare: none, interrupted: none, reserveOpenings: none, firstMate: none, engineer: none, register: none, cancel: none,
  }
}
`, 0o500)

// Replaces only the archive, signing and seal. The app folder has the packaged shape.
const bundler = file('bundler.mjs', `
import fs from 'node:fs'
export async function prepareBundle({ out, stage, name, STOCK_ZIP }) {
  if (STOCK_ZIP !== 'stock') throw Error('unverified archive')
  const app = out + '/' + name + '.app', resources = app + '/Contents/Resources'
  fs.mkdirSync(resources, { recursive: true, mode: 0o700 })
  return { app, archive: async () => fs.promises.cp(stage, resources + '/app.asar', { recursive: true }).then(() => {
    if (process.env.FAIL_STAGE === 'archive') throw Error('archive stopped')
  }), seal: () => {
    if (process.env.FAIL_STAGE === 'seal') throw Error('seal stopped')
    return 'a'.repeat(40)
  } }
}`)
const hook = file('hook.mjs', `
import { registerHooks } from 'node:module'
registerHooks({ resolve(specifier, context, next) {
  return specifier === './development-bundle.mjs' ? { url: 'file://${bundler}', shortCircuit: true } : next(specifier, context)
} })`)

let slots = 0
function pack(env = {}, crew = { CREW_CLAUDE: claude, CREW_SHIP: ship }) {
  const slot = 's' + String.fromCharCode(97 + slots++)
  const done = spawnSync(process.execPath, ['--import', hook, 'desktop/package.mjs', root, slot, 'test', 'journal', cli, home, repo, 'demo'], {
    cwd: repoRoot, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: root, ...crew, ...env },
  })
  const out = join(root, slot)
  return { ok: done.status === 0, stderr: done.stderr, src: join(out, 'src'), resources: join(out, 'Marlotte Development.app/Contents/Resources') }
}
const bridged = { CREW_BRIDGE: bridge, CREW_BRIDGE_SHA256: sha(fs.readFileSync(bridge)), STOCK_ZIP: 'stock', PACK_TOOLS: root }

// Runs main.cjs as Electron's main process and prints what it did: a window or a refusal.
const runner = file('run.cjs', `
const Module = require('node:module'), { EventEmitter } = require('node:events'), { join } = require('node:path')
const [src, resources] = process.argv.slice(2)
const record = globalThis.record = { windows: [], notices: [], handlers: [], menus: [] }
process.type = 'browser'
process.resourcesPath = resources
require.extensions['.node'] = require.extensions['.js']
const finish = code => { require('node:fs').writeSync(1, JSON.stringify({ ...record, code })); process.exit(0) }
class BrowserWindow extends EventEmitter {
  constructor(options) {
    super()
    this.webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler() {}, isDestroyed: () => false, send() {} })
    record.windows.push({ args: options.webPreferences.additionalArguments })
  }
  loadURL(url) { record.windows.at(-1).url = url; setTimeout(() => finish(null), 50) }
  static getAllWindows() { return [] }
}
const app = Object.assign(new EventEmitter(), {
  isPackaged: !process.env.UNPACKAGED, name: 'Marlotte Development', getPath: () => join(${JSON.stringify(root)}, 'appdata'), setPath() {}, setName() {},
  commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, releaseSingleInstanceLock() {},
  whenReady: async () => {}, exit: finish, quit() {},
})
const isolated = Object.assign(new EventEmitter(), {
  setPermissionRequestHandler() {}, setPermissionCheckHandler() {},
  protocol: { handle() {} }, webRequest: { onBeforeRequest() {} },
})
const electron = {
  app, BrowserWindow, protocol: { registerSchemesAsPrivileged() {} }, session: { fromPartition() { if (process.env.FAKE_START) throw Error(process.env.FAKE_START); return isolated } },
  ipcMain: { handle: key => record.handlers.push(key), on() {} },
  Menu: { setApplicationMenu(menu) { record.menus = menu }, buildFromTemplate: t => t.map(x => x.label ?? x.role) },
  shell: { openPath: async () => '' },
  dialog: { showMessageBox: async (...args) => { record.notices.push(args.at(-1).message); record.detail = args.at(-1).detail; return { response: 0 } } },
}
const load = Module._load
Module._load = (name, ...rest) => name === 'electron' ? electron : load(name, ...rest)
process.argv = [process.argv[0], ...process.argv.slice(4)]
require(join(src, 'main.cjs'))
`)
function launch(src, resources, env = {}, args = []) {
  const done = spawnSync(process.execPath, [runner, src, resources, '--build-marlotte', ...args], {
    encoding: 'utf8', timeout: 20_000, env: { PATH: '/usr/bin:/bin', HOME: root, ...env },
  })
  assert.ok(done.stdout, done.stderr)
  return { ...JSON.parse(done.stdout), said: done.stderr }
}
const refused = (result, message = /couldn’t verify this crew build/) => {
  assert.deepEqual(result.windows, [])
  assert.equal(result.notices.length, 1)
  assert.match(result.notices[0], message)
  assert.match(result.said, /^Marlotte did not open: \w*Error\b[^]*\n +at /)
  assert.equal(result.code, 1)
}
const opened = result => {
  assert.deepEqual(result.notices, [])
  assert.equal(result.windows.length, 1)
  assert.equal(result.windows[0].url, 'development://local/index.html')
}

const built = pack(bridged)
const inApp = join(built.resources, 'app.asar')
// A changed copy of the packaged app, as a build or a disk could leave it.
function altered(change) {
  const resources = join(fs.mkdtempSync(join(root, 'altered-')), 'Resources')
  fs.cpSync(built.resources, resources, { recursive: true })
  const at = name => join(resources, name)
  change(at, (name, edit) => {
    const mode = fs.statSync(at(name)).mode & 0o777
    fs.chmodSync(at(name), 0o600)
    fs.writeFileSync(at(name), edit(fs.readFileSync(at(name), 'utf8')))
    fs.chmodSync(at(name), mode)
  })
  return launch(at('app.asar'), resources)
}

test('the staged crew app can load the selected conversation reader and its dependencies', () => {
  assert.ok(built.ok,built.stderr)
  const reader=require(join(built.src,'crew-request.cjs'))
  assert.equal(typeof reader.crewRequest,'function')
  assert.equal(typeof reader.forDisplay,'function')
  assert.throws(()=>reader.forDisplay({},'demo','review-changes'))
})

test('a packaged app with the reviewed bridge opens its enrolled Ship through the native binding', () => {
  assert.ok(built.ok, built.stderr)
  const result = launch(inApp, built.resources)
  opened(result)
  assert.equal(result.taken, 1)
  assert.deepEqual(result.scope, [ship, home, home + '.crew-hosts/demo', repo, home + '.crew-worktrees/demo'])
})

test('missing thread operations refuse startup before consuming the enrolled service', () => {
  const result = launch(inApp, built.resources, { FAKE_MISSING_METHOD: '1' })
  refused(result)
  assert.equal(result.taken, undefined)
})

test('a start that fails says why in the notice and on stderr', () => {
  const result = launch(inApp, built.resources, { FAKE_START: 'the partition is gone' })
  refused(result, /^Marlotte couldn’t open$/)
  assert.equal(result.detail, 'the partition is gone')
  assert.match(result.said, /the partition is gone/)
  assert.match(launch(inApp, built.resources, { FAKE_ENGINE: 'down' }).said, /Crew Engine unavailable/)
})

test('a build without the bridge starts as before and never asks for the native service', () => {
  for (const crew of [undefined, {}]) {
    const plain = pack({}, crew)
    assert.ok(plain.ok, plain.stderr)
    assert.ok(!fs.existsSync(plain.resources))
    for (const file of ['pilot-menu','pilot-example','pilot-suites','pilot-suite-history','fixture-suites'])
      assert.ok(!fs.existsSync(join(plain.src,file+'.cjs')))
    const result = launch(plain.src, built.resources)
    opened(result)
    assert.equal(result.taken, undefined)
  }
})

test('launch arguments and environment cannot supply pins, a bridge or another Ship', () => {
  const env = { CREW_SHIP: 'other', CREW_BRIDGE: '/private/tmp/other', CREW_BRIDGE_SHA256: '0'.repeat(64), CREW_CLAUDE: '/bin/sh' }
  const result = launch(inApp, built.resources, env, ['--ship=other', '--crew-bridge=/private/tmp/other'])
  opened(result)
  assert.equal(result.scope[0], ship)
  const plain = pack()
  assert.equal(launch(plain.src, built.resources, { ...env, ...bridged }).taken, undefined)
  // The renderer has no channel that names a Ship, a pin or a bridge.
  assert.ok(!result.handlers.some(key => /pin|bridge|enrol|ship/i.test(key)), result.handlers.join())
})

test('a changed bridge, plan, launcher pin or pins module opens nothing', () => {
  refused(altered((at, edit) => edit('crew_bridge.node', s => s + '\n')))
  refused(altered(at => fs.renameSync(at('crew_bridge.node'), at('elsewhere.node'))))
  refused(altered(at => fs.chmodSync(at('crew_bridge.node'), 0o722)))
  refused(altered((at, edit) => edit('app.asar/package.json', s => s.replaceAll('"ship":"demo"', '"ship":"other"'))))
  refused(altered(at => fs.rmSync(at('app.asar/crew-pins.cjs'))))
  refused(altered((at, edit) => edit('app.asar/crew-pins.cjs', () => 'module.exports = {}\n')))
  refused(altered((at, edit) => edit('app.asar/crew-pins.cjs', s => s.replace(sha(fs.readFileSync(claude)), '0'.repeat(64)))))
  // A build with pins whose crew section is gone must not open the plain journal.
  refused(altered((at, edit) => edit('app.asar/package.json', s => {
    const pkg = JSON.parse(s)
    delete pkg.buildPlan.journal.crew
    return JSON.stringify(pkg)
  })))
})

test('a missing or changed enrolment, an unready Engine and a bridge for another Ship open nothing', () => {
  const marker = home + '.crew-hosts/demo/desktop-roots-v2'
  const saved = fs.readFileSync(marker)
  fs.rmSync(marker)
  try {
    refused(launch(inApp, built.resources))
    assert.ok(!fs.existsSync(marker), 'startup never enrols')
    fs.writeFileSync(marker, String(saved).replace('"demo"', '"other"'), { mode: 0o600 })
    refused(launch(inApp, built.resources))
  } finally { fs.writeFileSync(marker, saved, { mode: 0o600 }) }
  refused(launch(inApp, built.resources, { FAKE_ENGINE: 'down' }), /couldn’t verify the crew Engine/)

  dir('foreign')
  const foreign = file('foreign/crew_bridge.node', fs.readFileSync(bridge, 'utf8').replace('["demo"', '["other"'), 0o500)
  const other = pack({ ...bridged, CREW_BRIDGE: foreign, CREW_BRIDGE_SHA256: sha(fs.readFileSync(foreign)) })
  assert.ok(other.ok, other.stderr)
  refused(launch(join(other.resources, 'app.asar'), other.resources))
  opened(launch(inApp, built.resources))
})

test('the packager refuses an unpinned, mismatched or unsealed bridge, and an unfinished build opens nothing', () => {
  for (const env of [
    { ...bridged, CREW_BRIDGE_SHA256: undefined },
    { ...bridged, CREW_BRIDGE: undefined },
    { ...bridged, CREW_BRIDGE_SHA256: '0'.repeat(64) },
    { ...bridged, STOCK_ZIP: undefined },
    { ...bridged, PACK_TOOLS: undefined },
  ]) {
    const result = pack(env)
    assert.ok(!result.ok)
    assert.ok(!fs.existsSync(join(result.src, 'crew-pins.cjs')))
  }
  assert.ok(!pack(bridged, {}).ok, 'a bridge needs an enrolled Ship')
  const stopped = pack({ ...bridged, STOCK_ZIP: 'unverified' })
  assert.ok(!stopped.ok)
  refused(launch(stopped.src, built.resources))
})

test('source stages, loose copies and failed archives cannot supply native pins', () => {
  assert.ok(!fs.existsSync(join(built.src, 'crew-pins.cjs')))
  refused(launch(inApp, built.resources, { UNPACKAGED: '1' }))
  const loose = dir('loose')
  fs.cpSync(inApp, loose, {recursive: true})
  refused(launch(loose, built.resources))
  for (const FAIL_STAGE of ['archive', 'seal']) {
    const failed = pack({ ...bridged, FAIL_STAGE })
    assert.equal(failed.ok, false)
    assert.match(failed.stderr, new RegExp(FAIL_STAGE + ' stopped'))
    assert.ok(!fs.existsSync(join(failed.src, 'crew-pins.cjs')))
    refused(launch(failed.src, built.resources))
  }
})

test('review stage alone opens the offline Crew menu and refuses packaged or launcher-backed operation',t=>{
  const base=fs.mkdtempSync('/private/tmp/d21-crew-')
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}))
  const folder=name=>{
    const path=join(base,name)
    fs.mkdirSync(path,{recursive:true,mode:0o700})
    return path
  }
  const home=folder('home'), repo=folder('repo')
  folder('home.crew-hosts/demo')
  folder('home.crew-worktrees/demo')
  enroll({home,repo,ship:'demo'})
  const cli=join(base,'cli')
  fs.writeFileSync(cli,'#!/bin/sh\nexit 2\n',{mode:0o700})
  const stage=(slot,extra)=>spawnSync(process.execPath,[
    'desktop/package.mjs',base,slot,'test','review',cli,home,repo,'review-changes'
  ],{cwd:repoRoot,encoding:'utf8',env:{PATH:process.env.PATH,HOME:base,...extra}})
  const result=stage('review')
  assert.equal(result.status,0,result.stderr)
  const src=join(base,'review','src')
  const local=launch(src,built.resources,{UNPACKAGED:'1'})
  opened(local)
  assert.ok(local.menus.includes('Crew'))
  assert.ok(local.handlers.includes('journal-recheck'))
  assert.ok(!local.handlers.includes('sitting-act') && !local.handlers.includes('crew-act'))
  refused(launch(src,built.resources))
  assert.notEqual(stage('live',{CREW_CLAUDE:cli,CREW_SHIP:'demo'}).status,0)
})

test('named development journal is read-only, sealed-location only and has no crew launcher',()=>{
  const done=spawnSync(process.execPath,['--import',hook,'desktop/package.mjs',root,'real','test','journal',cli,home,repo,'demo','--named-status',ship],{
    cwd:repoRoot,encoding:'utf8',env:{PATH:process.env.PATH,HOME:root,STOCK_ZIP:'stock',PACK_TOOLS:root},
  })
  assert.equal(done.status,0,done.stderr)
  const resources=join(root,'real','Marlotte Development.app','Contents','Resources')
  const src=join(resources,'app.asar')
  const result=launch(src,resources)
  opened(result)
  assert.deepEqual(result.windows[0].args,['--operator-view','--journal-view','--journal-only','--crew-status'])
  assert.ok(!result.handlers.includes('crew-act'))
  assert.equal(fs.existsSync(join(src,'crew-runtime.cjs')),false)
  assert.equal(fs.existsSync(join(src,'dialogue-rehearsal.cjs')),false)
  refused(launch(src,resources,{UNPACKAGED:'1'}),/read-only/)
  refused(launch(src,join(root,'other')),/read-only/)
  const file=join(src,'package.json'),pkg=JSON.parse(fs.readFileSync(file))
  pkg.buildPlan.journal.state=home
  fs.writeFileSync(file,JSON.stringify(pkg))
  refused(launch(src,resources),/read-only/)
})

test('messaging bundle opens a pinned Engineer inbox without launch, binding or permission controls',()=>{
  dir('native/pilot')
  const base=dir('d21-pilot')
  // The development startup gate requires a direct child of /private/tmp.
  const tmp=fs.mkdtempSync('/private/tmp/d21-dialogue-')
  try {
    const journal=require('./fixtures/dialogue-records.cjs')(base,'review')
    const addon=file('native/pilot/crew_bridge.node',`
      const api=(${require('./fixture-addon.cjs').fixture.toString()})()
      const id=type=>type+'_'+'0'.repeat(26)
      const thread=id('th'),peer=id('cr'),binding=id('bd'),epoch=1,since='2026-12-22T11:00:00Z'
      const reply=(op,result)=>JSON.stringify({ok:true,result,receipt:{op,id:id('rc'),v:1,
        caller:{kind:'person',id:'owner',authenticated:true,via:'socket'},owner_channel:'file',outcome:'ok'}})
      Object.assign(api.NativeCrew.prototype,{
        matches:()=>true,
        dialogueRecipient(name){
          globalThis.record.recipient=name
          if(process.env.VACANT)throw Error()
          return JSON.stringify({peer,binding,epoch,since})
        },
        ownerDialogue(voyage,name,session,version){
          if(voyage!=='review'||name!=='engineer'||session!==binding||version!==epoch)throw Error()
          return new api.NativeDialogue()
        }
      })
      api.NativeOwnerWatch=class {
        close(){}
        next(){if(this.ready)return new Promise(()=>{});this.ready=true;return 'connected'}
      }
      api.NativeDialogue=class {
        roster(){return reply('crew.roles',{roles:[{ship:'demo',name:'engineer',role:{id:peer},holder:{binding,epoch}}]})}
        open(){return reply('threads.open',{thread})}
        list(){return reply('threads.list',{threads:[{thread,scope:{ship:'demo',voyage:'review'},participants:[{party:'owner'},{party:peer}]}]})}
        read(){globalThis.record.history=true;return reply('threads.read',{thread,messages:[]})}
        postToHolder(){throw Error('unexpected post')}
        watch(){return new api.NativeOwnerWatch()}
      }
      api.takeDesktop=()=>Object.create(api.NativeCrew.prototype)
      module.exports=api
    `,0o500)
    const done=spawnSync(process.execPath,['--import',hook,'desktop/package.mjs',tmp,'real','test','journal',
      journal.cli,home,repo,'review','--messaging',ship,'engineer'],{cwd:repoRoot,encoding:'utf8',
      env:{PATH:process.env.PATH,HOME:root,...bridged,CREW_BRIDGE:addon,CREW_BRIDGE_SHA256:sha(fs.readFileSync(addon))}})
    assert.equal(done.status,0,done.stderr)
    const resources=join(tmp,'real','Marlotte Development.app/Contents/Resources'),src=join(resources,'app.asar')
    for(const file of ['crew-runtime','crew-host','crew-supervisor','dialogue-rehearsal','claude-connector'])
      assert.equal(fs.existsSync(join(src,file+'.cjs')),false)
    const result=launch(src,resources,{CREW_SHIP:'other',CREW_CLAUDE:claude})
    opened(result)
    assert.equal(result.recipient,'engineer')
    assert.equal(result.history,true)
    assert.ok(result.handlers.includes('crew-read') && result.handlers.includes('crew-act'))
    assert.ok(!result.handlers.includes('sitting-act') && !result.windows[0].args.includes('--journal-only'))
    refused(launch(src,resources,{VACANT:'1'}),/open this crew conversation/)
    refused(launch(src,resources,{UNPACKAGED:'1'}))
    const fileName=join(src,'package.json'),pkg=JSON.parse(fs.readFileSync(fileName))
    pkg.buildPlan.journal.voyage='elsewhere'
    fs.writeFileSync(fileName,JSON.stringify(pkg))
    const tampered=launch(src,resources)
    refused(tampered)
    assert.equal(tampered.recipient,undefined)
  } finally {fs.rmSync(tmp,{recursive:true,force:true})}
})
