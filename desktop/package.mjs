// Offline development packaging only. Never run an install script or use the release updater.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { inputs, bundle, styles } from '../workspace/tools/guard.mjs'
const [base, slot, profile, trial] = process.argv.slice(2)
assert(createRequire(import.meta.url)('./startup.cjs').disposableBase.test(base) && fs.realpathSync(base) === base)
assert(['dev', 'preview', 'test'].includes(profile) && /^[a-z]+$/.test(slot))
const fixture = trial === 'qualification' && profile === 'preview'
const attended = trial === 'attended' && profile === 'dev'
const codex = (fixture || attended) ? {
  fixture, node: process.execPath, home: process.env.CFG_HOME,
  trial: fixture ? path.join(base,slot) : process.env.S61_TRIAL_DIR,
} : undefined
if (codex) assert(path.isAbsolute(codex.home) && path.isAbsolute(codex.trial))
const native = trial==='native' && profile==='dev'
const assignment = native || (trial === 'assignment' && profile === 'test')
const development=assignment?{node:process.execPath,home:native?process.env.CFG_HOME:path.join(base,profile),fixture:!native}:undefined
// Produce a disposable source stage only. It cannot reach signing or install.
const voyage = trial === 'voyage' && profile === 'test'
const building = ['build-test', 'build'].includes(trial) && profile === 'test'
const observing = ['operator', 'operator-test'].includes(trial) && profile === 'test'
const reviewFixture = trial === 'review' && profile === 'test'
const journaling = (trial === 'journal' || reviewFixture) && profile === 'test'
// The app that is installed, by desktop/package-app.mjs, which seals what this leaves. No folder of a person's is opened
// or made here: the app does that itself, at its first open (installed.cjs).
const installed = trial === 'installed' && profile === 'dev' ? JSON.parse(process.argv[6]) : undefined
const sourceOnly = voyage || building || observing || journaling || !!installed
const silent = trial === 'operator-test' || trial === 'build-test' || voyage || (assignment && !native) || fixture || trial === 'exercise' || trial === 'hidden'
assert(sourceOnly || assignment || codex || !trial || trial === 'hidden' || (trial === 'exercise' && profile === 'test'))
const { STOCK_ZIP, PACK_TOOLS } = process.env
// Local, sealed read-only test application with its own macOS identity.
const namedStatus = journaling && trial==='journal' && process.argv[10]==='--named-status'
if (namedStatus) assert(STOCK_ZIP && PACK_TOOLS && slot==='real' && process.argv.length===12)
const sha = (b) => createHash('sha256').update(b).digest('hex')
const read = fs.readFileSync
if (!sourceOnly) assert.equal(
  sha(read(STOCK_ZIP)),
  '6ccded869a1211225ae94258a0988429fe02aedbdafd979e09fb91c9445a01b3',
)

const run = (c, ...args) => execFileSync(c, args, { encoding: 'utf8' }).trim()
const desktop = import.meta.dirname
const pin = run('git', 'rev-parse', 'HEAD')
const out = path.join(base, slot),
  stage = out + '/src',
  compile = out + '/compile'
const name = 'Marlotte Development',
  app = out + '/' + name + '.app',
  c = app + '/Contents'
fs.mkdirSync(out)
fs.mkdirSync(stage)
fs.mkdirSync(compile)
process.chdir(path.join(desktop, '../workspace'))
const snapshot = new Map(inputs().map((p) => [p, read(p)]))
const modules = bundle(compile, snapshot, true)
execFileSync(process.execPath, ['tools/ux-contracts.cjs', compile + '/out'], { stdio:'inherit' })
assert(!/workspaceLab|attendedCodex|sessionStorage|fixtures\//.test(modules))
const emit = (file, body) => fs.writeFileSync(stage + '/' + file, body, { flag: 'wx' })
fs.mkdirSync(stage + '/model')
for (const id of ['preferences', 'words'])
  emit('model/' + id + '.js', read(compile + '/out/model/' + id + '.js'))
for (const id of ['main', 'closing', 'app-life', 'leave-asks', 'edit-menu', 'page-link', 'profile', 'attention', 'step-needs', 'location', 'startup', 'conversation', 'reports', 'deck'])
  emit(id + '.cjs', read(desktop + '/' + id + '.cjs'))
emit('private-files.cjs', read(desktop + '/private-files.cjs'))
emit('acceptance.cjs', read(desktop + '/acceptance.cjs')) // deck needs it in every build
emit('parts.json', JSON.stringify(createRequire(import.meta.url)('./reports.cjs').partsIndex(
  [...snapshot].filter(([file]) => /^(browser|components|blocks)\/.*\.ts$/.test(file)).map(([file, data]) => [file, data.toString()]))))
emit('preload.cjs', sourceOnly ? createRequire(import.meta.url)('./preload-source.cjs').inspectionPreload() : read(desktop + '/preload.cjs'))
if (codex) emit('attended.cjs', read(desktop + '/attended.cjs'))
if (fixture) emit('exercise.cjs', read(desktop + '/tests/attended.cjs'))
// Only a plain development build opens the persistent profile, resolved at
// run time. Every trial and every preview or test build stays disposable,
// in the folder this slot names under base.
const kind = profile === 'dev' && (!trial || installed) ? 'development' : profile === 'dev' ? 'test' : profile
// What a build with crew needs, and what every build with a journal needs.
function crewFiles() {
  for (const dir of ['agents', 'agents/claude', 'agents/codex']) fs.mkdirSync(stage + '/' + dir)
  for (const name of ['agents/claude/actions', 'agents/claude/asks', 'agents/claude/index', 'agents/claude/launch', 'agents/claude/record', 'agents/claude/session', 'agents/codex/account', 'agents/codex/actions', 'agents/codex/asks', 'agents/codex/guidance', 'agents/codex/index', 'agents/codex/launch', 'agents/codex/modes', 'agents/codex/programs', 'agents/codex/record', 'agents/codex/session', 'agents/codex/toolbox', 'agents/codex/wire', 'agents/index', 'agents/keep', 'agents/shown']) emit(name + '.cjs', read(desktop + '/' + name + '.cjs'))
  for (const id of ['page', 'page-join', 'page-text']) emit('model/' + id + '.js', read(compile + '/out/model/' + id + '.js'))
  for (const name of ['crew-host', 'own-session', 'own-start', 'own-stopped', 'own-calls', 'crew-line', 'own-hooks', 'own-engine', 'own-role', 'own-transcript', 'own-turns', 'own-messages', 'own-box', 'marked-pictures', 'command-run', 'own-runs', 'recall', 'comments', 'trial-moved', 'tools-main', 'tools-server', 'report-files', 'goal', 'crew-state', 'crew-runtime', 'crew-startup', 'native-package-check', 'opening-store', 'thread-opening', 'thread-delivery', 'thread-route', 'thread-viewer', 'thread-conversation', 'thread-subscription', 'thread-wake', 'native-thread-session', 'crew-exchange', 'crew-request', 'crew-review', 'crew-history', 'review-broker', 'review-recovery', 'review-turns', 'native-hosting', 'role-registration', 'structure-main', 'pages-main', 'report-store', 'release-main', 'hosted-prompt', 'hosted-files', 'first-mate-supervisor', 'crew-supervisor', 'claude-connector', 'first-mate-protocol', 'layouts-main']) emit(name + '.cjs', read(desktop + '/' + name + '.cjs'))
}
function journalFiles() {
  emit('past-voyages.cjs', read(desktop + '/past-voyages.cjs'))
  emit('decision-text.cjs', read(desktop + '/decision-text.cjs'))
  emit('plan-hold.cjs', read(desktop + '/plan-hold.cjs'))
  emit('mission-names.cjs', read(desktop + '/mission-names.cjs'))
  emit('presses.cjs', read(desktop + '/presses.cjs'))
  emit('plan-approval.cjs', read(desktop + '/plan-approval.cjs'))
  emit('plan-lines.cjs', read(desktop + '/plan-lines.cjs')); emit('playbooks.cjs', read(desktop + '/playbooks.cjs'))
  emit('ship-search.cjs', read(desktop + '/ship-search.cjs'))
  emit('journal.cjs', read(desktop + '/journal.cjs'))
  emit('sitting.cjs', read(desktop + '/sitting.cjs'))
  emit('voyage-close.cjs', read(desktop + '/voyage-close.cjs'))
  emit('marks.cjs', read(desktop + '/marks.cjs'))
  emit('quiz.cjs', read(desktop + '/quiz.cjs'))
  emit('moved.cjs', read(desktop + '/moved.cjs'))
  emit('rulings.cjs', read(desktop + '/rulings.cjs'))
  emit('handover.cjs', read(desktop + '/handover.cjs'))
  emit('after-stop.cjs', read(desktop + '/after-stop.cjs'))
  emit('merge.cjs', read(desktop + '/merge.cjs'))
  emit('landing.cjs', read(desktop + '/landing.cjs'))
  emit('planned.cjs', read(desktop + '/planned.cjs'))
  emit('voyage-drafts.cjs', read(desktop + '/voyage-drafts.cjs'))
  emit('result-media.cjs', read(desktop + '/result-media.cjs'))
  emit('evidence-files.cjs', read(desktop + '/evidence-files.cjs'))
  emit('work.cjs', read(desktop + '/work.cjs'))
  emit('unkept.cjs', read(desktop + '/unkept.cjs'))
  emit('work-git.cjs', read(desktop + '/work-git.cjs'))
  emit('work-share.cjs', read(desktop + '/work-share.cjs'))
  emit('work-aside.cjs', read(desktop + '/work-aside.cjs'))
}
let buildPlan, bridge
if (observing) {
  const [directory, bin] = process.argv.slice(6)
  const compose = process.argv[8] === '--compose'
  if (compose) assert(directory === path.join(base,'run') && !fs.existsSync(directory))
  for (const dir of compose ? [base, bin] : [base, directory, bin]) {
    const stat = fs.lstatSync(dir)
    assert(fs.realpathSync(dir) === dir && stat.isDirectory() &&
      stat.uid === process.getuid() && !(stat.mode & 0o077))
  }
  const plan = compose ? null : read(path.join(directory, 'plan.json'))
  const {session,pins} = compose ? {session:null,pins:{}} : JSON.parse(plan)
  if (!compose) assert(/^[0-9a-f]{32}$/.test(session))
  for (const file of ['voyage','engine','engine.sha256']) {
    const name = path.join(bin,file)
    if (compose) pins[file] = sha(read(name))
    assert(fs.lstatSync(name).isFile() && sha(read(name)) === pins[file])
  }
  const reader = path.join(stage, 'voyage-view')
  fs.mkdirSync(path.join(stage,'crewlib'))
  for (const file of ['voyage-view','voyage-offline','crewlib/protocol.py','crewlib/roles.py'])
    emit(file,read(path.resolve(desktop,'../scripts',file)))
  const python = run('python3','-I','-B','-c','import sys;print(sys.executable)')
  buildPlan = {version:1, operator:{directory,bin,session,python,reader,readerHash:sha(read(reader)),planHash:plan && sha(plan)}}
  // Optional observer for one explicitly selected private Ship. Never package a ticket.
  const crewIndex = process.argv.indexOf('--crew', 8)
  if (crewIndex !== -1) {
    const [exe, root] = process.argv.slice(crewIndex+1)
    const identity = path.join(root,'identity')
    const observer = path.join(root,'tickets','observer')
    for (const file of [exe,root,identity,observer]) {
      const info = fs.lstatSync(file)
      assert(fs.realpathSync(file) === file && info.uid === process.getuid() &&
        (file === root ? info.isDirectory() : info.isFile()) &&
        !(info.mode & (file === exe ? 0o022 : 0o077)))
    }
    buildPlan.operator.crew = {exe,root,hash:sha(read(exe)),identity:sha(read(identity))}
  }
  if (compose || process.argv[8] === '--control') {
    const tools = ['voyage-control','marlotte-work','voyage-view','voyage-offline',
      'crewlib/roles.py','crewlib/protocol.py','crewlib/supervise.py']
    if (compose || JSON.parse(plan).simulation) tools.push('crewlib/permit.py','crewlib/turn.py')
    if (compose) {
      assert(pins.voyage === sha(read(path.resolve(desktop,'../scripts/voyage-offline'))))
      assert(pins.engine === read(path.join(bin,'engine.sha256'),'utf8').trim())
      buildPlan.operator.compose = {pins,node:process.execPath,nodeHash:sha(read(process.execPath))}
    }
    const paths = tools.map(file => path.resolve(desktop,'../scripts',file))
    const revision = compose ? pin : JSON.parse(plan).revision
    assert(revision === pin)
    buildPlan.operator.control = {revision,tool:paths[0],pins:paths.map(file => [file,sha(read(file))])}
  }
  for (const name of ['operator','agent-readiness']) emit(name+'.cjs',read(desktop+'/'+name+'.cjs'))
  if (silent) emit('build-test.cjs',read(desktop+'/tests/operator.cjs'))
}
if (journaling) {
  // A Voyage journal from one disposable Engine home, through its CLI. The Sitting
  // records answers, acceptances and send-backs there as the owner, keeping each pending
  // action in this stage until its outcome is known.
  const [cli, home, repo, voyage] = process.argv.slice(6)
  for (const [file, dir] of [[cli, false], [home, true], ...(repo ? [[repo, true]] : [])]) {
    const info = fs.lstatSync(file)
    assert(path.isAbsolute(file) && fs.realpathSync(file) === file && info.uid === process.getuid() &&
      (dir ? info.isDirectory() : info.isFile()))
  }
  assert(!(fs.lstatSync(home).mode & 0o077))
  // Copy the CLI alone: with no Engine beside it and none on PATH, it can never start one.
  const copy = path.join(out, 'marlotte')
  fs.copyFileSync(cli, copy, fs.constants.COPYFILE_EXCL)
  fs.chmodSync(copy, 0o700)
  assert.equal(sha(read(copy)), sha(read(cli)))
  buildPlan = {version:1, journal:{cli:copy, cliHash:sha(read(copy)), home, repo, voyage}}
  // Crew roles, when CREW_CLAUDE names the claude binary and CREW_SHIP the Ship. Each role's
  // worktree and private state survive replacement of this stage.
  const { CREW_CLAUDE, CREW_SHIP, CREW_PATH, CREW_OWN, CREW_BRIDGE, CREW_BRIDGE_SHA256 } = process.env
  // The reviewed native bridge and its digest come together, for an enrolled Ship only,
  // and only into a sealed app. A source stage never carries pins.
  assert(!CREW_BRIDGE === !CREW_BRIDGE_SHA256)
  assert(!CREW_BRIDGE || (CREW_CLAUDE && STOCK_ZIP && PACK_TOOLS))
  if (reviewFixture) {
    // Source-only rehearsal. No launcher, native bridge, Sitting or credential.
    assert(!CREW_CLAUDE && !CREW_BRIDGE && !CREW_BRIDGE_SHA256)
    assert(/^\/private\/tmp\/d21-crew-[\w-]+$/.test(base) && home === base + '/home' &&
      repo === base + '/repo' && cli.startsWith(base + '/') && voyage === 'review-changes')
    const ship = 'demo'
    const storage = createRequire(import.meta.url)('./crew-state.cjs').stage({home, repo, ship})
    buildPlan.journal.pilot = {ship,...storage}
    for (const name of ['crew-startup','native-package-check','pilot-menu','pilot-evidence','pilot-suites','pilot-suite-history','pilot-turn','pilot-review','pilot-select','pilot-check','pilot-example','pilot-change',
      'pilot-workspace','crew-state','crew-supervisor'])
      emit(name + '.cjs',read(desktop + '/' + name + '.cjs'))
  } else if (namedStatus || process.argv[10] === '--crew-status') {
    assert(!CREW_CLAUDE && !CREW_BRIDGE && (namedStatus || (!STOCK_ZIP && !PACK_TOOLS)) && process.argv.length === 12)
    buildPlan.journal.statusShip = process.argv[11]
    emit('crew-enrollment-status.cjs',read(desktop+'/crew-enrollment-status.cjs'))
  } else if (process.argv[10] === '--visuals') {
    assert(!CREW_CLAUDE && !CREW_BRIDGE && repo && voyage)
    buildPlan.journal.visuals = createRequire(import.meta.url)('./visual-evidence.cjs').enroll(repo)
    emit('visual-evidence.cjs',read(desktop+'/visual-evidence.cjs'))
  } else if (CREW_CLAUDE) {
    assert(repo && path.isAbsolute(CREW_CLAUDE) && fs.statSync(CREW_CLAUDE).isFile() && /^[a-z0-9][a-z0-9-]{0,63}$/.test(CREW_SHIP))
    assert(fs.realpathSync.native(CREW_CLAUDE) === CREW_CLAUDE)
    const launcher = fs.lstatSync(CREW_CLAUDE)
    assert(launcher.nlink === 1 && !(launcher.mode & 0o7022) &&
      [0,process.getuid()].includes(launcher.uid) && launcher.size > 0 && launcher.size <= 1024 * 1024 * 1024)
    fs.accessSync(CREW_CLAUDE,fs.constants.X_OK)
    createRequire(import.meta.url)('./native-package-check.cjs').protectedRoot(path.dirname(CREW_CLAUDE))
    const storage = createRequire(import.meta.url)('./crew-state.cjs').stage({ home, repo, ship: CREW_SHIP })
    buildPlan.journal.state = storage.state
    buildPlan.journal.crew = {claude: CREW_CLAUDE, ship: CREW_SHIP, ...storage, ...(CREW_OWN ? {own: CREW_OWN} : {}),
      path: CREW_PATH ?? `${path.dirname(CREW_CLAUDE)}:/usr/bin:/bin`}
    createRequire(import.meta.url)('./crew-host.cjs').validate({...buildPlan.journal, ...buildPlan.journal.crew})
    if (CREW_BRIDGE) {
      const { checkBridge, BRIDGE } = createRequire(import.meta.url)('./native-package-check.cjs')
      assert(path.basename(CREW_BRIDGE) === BRIDGE)
      assert(checkBridge({ root: path.dirname(CREW_BRIDGE), digest: CREW_BRIDGE_SHA256 }).ok)
      bridge = { file: CREW_BRIDGE, digest: CREW_BRIDGE_SHA256, name: BRIDGE, checkBridge }
    }
    crewFiles()
  } else {
    buildPlan.journal.state = path.join(out, 'sitting')
    fs.mkdirSync(buildPlan.journal.state, {mode: 0o700})
  }
  // Refuses this Mac's own Engine home, here and again at run time.
  createRequire(import.meta.url)('./journal.cjs').validate(buildPlan.journal)
  // main reads this for every journal build. A bridge build writes its pins once the
  // bundle exists, so one that stops early has no file here and refuses to open.
  if (!bridge) emit('crew-pins.cjs', 'module.exports = null\n')
  journalFiles()
}
if (installed) {
  crewFiles()
  journalFiles()
  for (const name of ['installed', 'opening', 'putting-back', 'setup', 'keeper', 'keeper-others', 'keeper-words', 'keeper-alerts', 'keeper-main', 'bring-work', 'bring-wrote', 'updates']) emit(name + '.cjs', read(desktop + '/' + name + '.cjs'))
}
if (building) {
  const engine = process.argv[6]
  const stat = fs.lstatSync(base)
  assert(stat.isDirectory() && stat.uid === process.getuid() && !(stat.mode & 0o077))
  assert(path.isAbsolute(engine) && fs.realpathSync(engine) === engine)
  assert(fs.statSync(engine).isFile() && !(fs.statSync(engine).mode & 0o022))
  fs.accessSync(engine, fs.constants.X_OK)
  const helper = path.join(out, 'build_marlotte')
  const digest = sha(read(engine))
  fs.copyFileSync(engine, helper, fs.constants.COPYFILE_EXCL)
  fs.chmodSync(helper, 0o700)
  assert.equal(sha(read(helper)), digest)
  buildPlan = {version:1, engine:helper, digest}
  emit('build.cjs', read(desktop + '/build.cjs'))
  if (process.argv[7]) {
    const inputDigest = process.argv[8]
    assert(/^[a-f0-9]{64}$/.test(inputDigest))
    const review = read(process.argv[7])
    assert(review.length <= 480 * 1024)
    buildPlan.review = { digest: sha(review), inputDigest }
    if (process.argv[9] !== undefined) {
      assert(['dispatch','auto'].includes(process.argv[9]))
      const automatic = process.argv[9] === 'auto'
      buildPlan.followup = automatic ? 'auto-v1' : 'followup-v1'
      if (automatic) {
        const pins = JSON.parse(read(process.argv[10], 'utf8'))
        assert(Object.keys(pins).every(key => ['claude','codex'].includes(key)))
        for (const pin of Object.values(pins)) {
          assert.deepEqual(Object.keys(pin).sort(), ['digest', 'path'])
          assert(path.isAbsolute(pin.path) && /^[a-f0-9]{64}$/.test(pin.digest))
        }
        // Offline package only. No enrollment, transport, account or credential.
        buildPlan.images = pins
        for (const name of ['agent-connection.cjs','agent-accounts.cjs'])
          emit(name, read(desktop + '/' + name))
      }
      emit('followup.cjs', read(desktop + '/followup.cjs'))
    }
    emit('review.json', review)
    emit('artifact.cjs', read(desktop + '/artifact.cjs'))
  }
  if (silent) emit('build-test.cjs', read(desktop + '/tests/build.cjs'))
}
const disposable = kind !== 'development'
const root = disposable ? base + '/' + profile : undefined
emit(
  'package.json',
  JSON.stringify({
    name: installed ? 'marlotte' : 'marlotte-development',
    productName: installed ? 'Marlotte' : name,
    installed,
    ...(namedStatus ? {statusBundle:1} : {}),
    version: installed?.version ?? '0.1.0',
    codex, assignment, development,
    voyage: voyage ? { version:1, node:process.execPath, digest:sha(read(process.execPath)), engine:process.argv[6] } : undefined,
    buildPlan,
    main: (building || observing) && silent ? 'build-test.cjs' : voyage ? 'journey-test.cjs' : assignment && !native ? 'assignment-test.cjs' : fixture ? 'exercise.cjs' : trial === 'exercise' ? 'launch.cjs' : 'main.cjs',
    silent,
    profile: installed ? 'installed' : kind,
    base: disposable ? base : undefined,
    folder: disposable ? profile : undefined,
    pin,
    slot,
    schema: 1,
  }),
)
if (voyage) {
  assert(path.isAbsolute(process.argv[6]) && fs.realpathSync(process.argv[6]) === process.argv[6])
  for (const file of ['voyage.cjs','voyage-worker.cjs','voyage-evidence.cjs','voyage-engine.cjs'])
    emit(file, read(path.join(desktop,file)))
  for (const file of ['inspection.cjs','artifact.cjs']) emit(file, read(path.join(desktop,file)))
  emit('journey-test.cjs', read(path.join(desktop,'tests/journey.cjs')))
}
if (assignment) {
  emit('assignment.cjs', read(desktop + '/assignment.cjs'))
  if (!native) emit('assignment-test.cjs', read(desktop + '/tests/assignment.cjs'))
}
if (trial === 'exercise') {
  emit('launch.cjs', read(desktop + '/tests/launch.cjs'))
  emit('example.cjs', read(desktop + '/tests/example.cjs'))
}
emit('theme.css', styles(snapshot))
const artwork = Object.fromEntries(['emblem-dark.svg', 'emblem-light.svg', ...['bosun', 'carpenter', 'engineer', 'first-mate', 'lookout', 'navigator', 'quartermaster', 'surveyor'].map(role => role + '.neutral.png')].map(name => [
  'art/' + name, 'data:image/' + (name.endsWith('.svg') ? 'svg+xml' : 'png') +
    ';base64,' + snapshot.get('design/art/' + name).toString('base64'),
]))
emit(
  'page.js',
  `const art=${JSON.stringify(artwork)};const modules={${modules}},cache={}
function load(id){if(!cache[id]){cache[id]={};modules[id](cache[id],load)}return cache[id]}
load("browser/development")`,
)
// srcdoc inherits the shell policy. Allow exactly the shipped report style.
const styleText = snapshot.get('components/report-style.ts').toString().match(/export const reportStyle = `([^`]+)`/)[1]
assert(!styleText.includes('${') && !styleText.includes('\\'))
const reportHash = createHash('sha256').update(styleText).digest('base64')
assert(snapshot.get('components/report-style.ts').toString().includes(`export const reportHash = '${reportHash}'`),
  'Recompute reportHash for reviewed preview CSS: ' + reportHash)
emit(
  'index.html',
  `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'sha256-${reportHash}'; img-src data:; media-src data:; base-uri 'none'; form-action 'none'">
<title>${installed ? 'Marlotte' : 'Marlotte Development'}</title><link rel="stylesheet" href="theme.css">
<main-host class="development">
<header></header>
<div class="tools" data-rename-hint hidden><span></span><button data-done></button></div>
<p role="alert" data-problem></p>
<div class="shell"><nav></nav><main>
<section class="private">
<h1 data-home-heading></h1>
<button data-return><span><strong></strong><small></small></span></button>
<h2><label for="private" data-word="draft"></label></h2>
<textarea id="private" maxlength="8192" spellcheck="false" placeholder="Write a note for yourself"></textarea>
<div class="privacy">Only on this Mac</div>
</section><div class="page" hidden></div>
<div class="tools save-line"><output></output><button hidden data-copy data-word="selectDraft"></button><button hidden data-discard data-word="discardLocal"></button></div>
</main></div>
<dialog class="prefs" aria-labelledby="pref-title"></dialog><dialog class="scope"></dialog></main-host>
<script src="page.js"></script></html>`,
)
// A file that is always loaded and was left out would only show when the app opens.
for (const file of fs.readdirSync(stage).filter(name => name.endsWith('.cjs')))
  for (const [, needs] of read(stage + '/' + file).toString().matchAll(/^(?:const|let|var) .*?require\('\.\/([\w-]+\.cjs)'\)/gm))
    assert(fs.existsSync(stage + '/' + needs), file + ' needs ' + needs + ', which is not in this build')
if (sourceOnly && !bridge && !namedStatus) process.exit(0)
const { prepareBundle } = await import('./development-bundle.mjs')
const { sign, archive, seal, a, plist } = await prepareBundle({
  out, stage, name, profile, silent, STOCK_ZIP, PACK_TOOLS,
})
if (namedStatus) {
  assert(!bridge && buildPlan.journal.statusShip && !buildPlan.journal.state && !buildPlan.journal.crew)
  await archive()
  console.log('prepared read-only',pin,seal())
  process.exit(0)
}
if (bridge) {
  // Pins are code sealed in the archive. Copy the reviewed bytes without signing them:
  // signing would change the pinned digest. The app's own seal covers the file.
  const { journal } = JSON.parse(read(stage + '/package.json')).buildPlan
  emit('crew-pins.cjs', `module.exports = ${JSON.stringify({ bridgeDigest: bridge.digest,
    journalDigest: sha(JSON.stringify(journal)), launcherDigest: sha(read(journal.crew.claude)) })}\n`)
  // The source tree is never a launchable copy of an enrolled package.
  try {
    await archive()
  } finally {
    fs.unlinkSync(path.join(stage, 'crew-pins.cjs'))
  }
  const resources = c + '/Resources'
  fs.copyFileSync(bridge.file, path.join(resources, bridge.name), fs.constants.COPYFILE_EXCL)
  fs.chmodSync(path.join(resources, bridge.name), 0o500)
  const cdhash = seal()
  assert(bridge.checkBridge({ root: resources, digest: bridge.digest }).ok)
  console.log('prepared', pin, slot, cdhash)
  process.exit(0)
}
await archive()
// Produce both siblings from this checkout, even when the UI is packaged
// from a private snapshot. Never copy a previous attended target by name.
const source = process.env.D22_SOURCE || path.resolve(desktop, '..')
const env = { ...process.env, RUSTFLAGS: '--cfg s5_offline --cfg s51_supervised --cfg d22_desktop' }
if (assignment) {
  fs.copyFileSync('tools/attended-guard.cjs', c + '/Resources/attended-guard.cjs')
  env.RUSTFLAGS += ' --cfg d3_assignment --cfg d3_native --cfg d3_mounted --cfg s6_live' +
    (native?' --cfg d3_attended':' --cfg c2_fixture')
  if(native) env.S61_TRIAL_DIR=out
}
delete env.GIT_DIR
delete env.GIT_WORK_TREE
delete env.CARGO_ENCODED_RUSTFLAGS
assert(path.isAbsolute(env.CARGO_TARGET_DIR))
assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: source, env, encoding: 'utf8' }).trim(), pin)
if (codex) {
  fs.copyFileSync('tools/attended-guard.cjs', c + '/Resources/attended-guard.cjs')
  env.RUSTFLAGS = '--cfg s5_offline --cfg s51_supervised --cfg s6_live --cfg d22_attended'
  if (fixture) env.RUSTFLAGS += ' --cfg c2_fixture'
  env.S61_TRIAL_DIR = codex.trial
}
const build = (...examples) => execFileSync('cargo', [
  'build', '--frozen', '-j2', '-p', 'marlotte-engined',
  ...examples.flatMap(example => ['--example',example]),
], { cwd: source, env, stdio: 'inherit' })
const helpers = {}
if (!codex) build('workspace_interaction',...(native?[]:['execution_host']))
for (const name of attended || native ? ['workspace_interaction'] : ['workspace_interaction', 'execution_host']) {
  if (codex) {
    if (name === 'execution_host')
      env.RUSTFLAGS = '--cfg s5_offline --cfg s51_supervised --cfg d22_desktop --cfg c2_fixture'
    build(name)
  }
  const dest = path.join(c, 'Resources', name)
  fs.copyFileSync(path.join(process.env.CARGO_TARGET_DIR, 'debug/examples', name), dest)
  fs.chmodSync(dest, 0o700)
  sign(dest)
  helpers[name] = sha(read(dest))
}
seal()
const meta = JSON.stringify({
  pin,
  profile: kind,
  root,
  slot,
  schema: 1,
  trial: trial === 'exercise',
  silent,
  helpers,
  asar: sha(read(a)),
  binary: sha(read(c + '/MacOS/' + name)),
  plist: sha(read(plist)),
})
fs.writeFileSync(out + '/manifest', meta, { flag: 'wx' })
console.log('prepared', pin, slot, sha(meta))
