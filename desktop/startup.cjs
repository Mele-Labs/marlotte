// Which profile this build may open, decided before Electron uses any data
// path. Plain Node with no Electron, so every decision here is portable.
//
// development  The persistent profile. Resolved at run time, created only
//              by identify, and opened only when identify says compatible.
// preview,     Disposable profiles under the packaging slot's base, kept in
// test         the folder the slot names (dev, preview or test). Harnesses
//              seed control files there before launch, so these roots keep
//              the existing private-directory contract and carry no identity.
//              Their location is still checked against protected data.
//
// Nothing here imports, copies or reads a profile under /private/tmp into
// the persistent profile.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { resolve, guarded } = require('./location.cjs')
const { identify, assess, directory, kinds } = require('./profile.cjs')

const disposableBase = /^\/private\/tmp\/d21-[\w-]+$/
// Confirmed: the identity was read and this build must not use it.
const confirmed = ['wrong-kind', 'refuse-newer-data', 'migration-required', 'unknown-format']
// Uncertain: the profile could not be established. It may be intact.
const uncertain = ['unreadable', 'unsafe', 'unrecognized', 'unavailable', 'interrupted', 'location']
const refusal = (verdict, root) => ({
  ok: false,
  certainty: confirmed.includes(verdict) ? 'confirmed' : 'uncertain',
  verdict: confirmed.includes(verdict) || uncertain.includes(verdict) ? verdict : 'unreadable',
  root,
})

// The profile the package names. Development carries no base or folder.
function profileOf(pkg) {
  const { profile: kind, schema, base, folder } = pkg || {}
  if (!kinds.includes(kind) || !Number.isSafeInteger(schema) || schema < 1) throw Error('package profile')
  if (kind === 'development') {
    if (base !== undefined || folder !== undefined) throw Error('package profile')
    return { kind, schema }
  }
  if (typeof base !== 'string' || typeof folder !== 'string') throw Error('package profile')
  return { kind, schema, base, folder }
}

function locator(p, { appData, home, env }) {
  return () =>
    p.kind === 'development'
      ? resolve({ kind: p.kind, appData, env, home })
      : resolve({ kind: p.kind, appData, base: p.base, folder: p.folder, env, home })
}

// decide(pkg, { appData, home, env }) -> { ok, kind, root, persistent, identity }
//                                      or { ok: false, certainty, verdict, root }
// basePattern exists for tests on systems without /private/tmp.
function decide(pkg, { appData, home = os.homedir(), env = process.env, basePattern = disposableBase } = {}) {
  let p, place
  try {
    p = profileOf(pkg)
    place = locator(p, { appData, home, env })()
  } catch {
    return refusal('location')
  }
  if (p.kind !== 'development') {
    if (!basePattern.test(p.base)) return refusal('location', place.root)
    try {
      directory(place.root)
    } catch {
      return refusal('unsafe', place.root)
    }
    return { ok: true, kind: p.kind, root: place.root, persistent: false }
  }
  // The root is used by its literal path, so its parent must be a real
  // path: a folder created through a link would then fail its own check.
  const parentIsReal = () => {
    const parent = path.dirname(place.root)
    return fs.realpathSync(parent) === parent
  }
  try {
    if (!parentIsReal()) return refusal('location', place.root)
  } catch {
    return refusal('location', place.root)
  }
  // Resolve again immediately before creating the root, so a location
  // that changed since the first check is not created.
  const again = locator(p, { appData, home, env })
  let moved = false
  const revalidate = () => {
    try {
      if (again().root === place.root && parentIsReal()) return true
    } catch {}
    moved = true
    return false
  }
  let r
  try {
    r = identify(place.root, { kind: p.kind, schema: p.schema }, undefined, revalidate)
  } catch {
    // A file system error, such as a full disk, while setting up the root.
    return refusal('unavailable', place.root)
  }
  if (moved) return refusal('location', place.root)
  if (r.verdict !== 'compatible') return refusal(r.verdict, place.root)
  return { ok: true, kind: p.kind, root: place.root, persistent: true, identity: r.identity }
}

// After this process holds exclusive ownership, check again, read only,
// before any profile data is opened.
function recheck(decision, schema) {
  if (!decision.ok || !decision.persistent) return decision
  let a
  try {
    a = assess(decision.root, { kind: 'development', schema })
  } catch {
    return refusal('unavailable', decision.root)
  }
  if (a.verdict !== 'compatible' || a.identity.id !== decision.identity.id) return refusal(a.verdict === 'compatible' ? 'unreadable' : a.verdict, decision.root)
  return decision
}

// A private folder that holds Chromium's paths until the profile is verified.
// Electron's default data folder for this app is the development profile
// itself, so it must never be left in place. The folder is never placed in
// or around protected data, even when TMPDIR points there.
function holding({ appData, home = os.homedir(), env = process.env, candidates = [os.tmpdir(), '/tmp'] } = {}) {
  // Without appData the guard cannot hold, so refuse rather than fail open.
  if (typeof appData !== 'string' || !path.isAbsolute(appData)) throw Error('holding needs an absolute appData')
  for (const candidate of candidates) {
    try {
      const dir = fs.realpathSync(candidate)
      // The new folder must not be, contain or sit inside protected data.
      // Its parent may well contain protected data, as the system temp folder can.
      if (guarded(path.join(dir, 'marlotte-development-holding'), { appData, home, env })) continue
      return fs.mkdtempSync(path.join(dir, 'marlotte-development-'))
    } catch {}
  }
  throw Error('no holding folder outside protected data')
}

// The refusal notice. Quit is the only action, so it is also the default and
// the cancel action. Wording separates a confirmed mismatch from a profile
// that could not be checked, and says that nothing was changed.
function notice(decision, home = os.homedir()) {
  const where = decision.root
    ? '\n\n' + (decision.root.startsWith(home + path.sep) ? '~' + decision.root.slice(home.length) : decision.root)
    : ''
  const unchanged = 'Nothing was opened or changed.'
  // [reason, recovery]. A recovery step appears only where one is true
  // and supported. There is no migration, so none is offered for it.
  const reasons = {
    'refuse-newer-data': ['Your data was saved by a newer version of Marlotte Development.', 'Open it with that version.'],
    'migration-required': ["Your data was saved by an earlier version that this version can't update."],
    'unknown-format': ["Your data uses a format this version doesn't recognize."],
    'wrong-kind': ['This data folder belongs to a different build of Marlotte Development.'],
    unrecognized: ["The data folder already contains files that Marlotte Development can't identify."],
    unreadable: ['The file that identifies your data is damaged or unexpected.'],
    unsafe: ["The data folder isn't a private folder owned by your account.", 'Make it private to your account, then open Marlotte Development again.'],
    unavailable: ["The data folder couldn't be set up."],
    interrupted: ['Another copy of Marlotte Development was starting at the same time.', 'Open Marlotte Development again.'],
    location: ["The data folder's location overlaps other Marlotte data or can't be resolved."],
  }
  const message = decision.certainty === 'confirmed'
    ? "Marlotte Development can't use your data"
    : "Marlotte Development couldn't check its data folder"
  const [reason, recovery] = reasons[decision.verdict]
  return {
    type: 'warning',
    message,
    detail: [reason, unchanged, recovery].filter(Boolean).join(' ') + where,
    buttons: ['Quit'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  }
}

// External recovery may select a development build only when the profile
// it would open is absent, empty or compatible. Read only.
function selectable(manifest, { appData, home = os.homedir(), env = process.env } = {}) {
  let place
  try {
    if (manifest.profile !== 'development' || 'root' in manifest) throw Error('not a development build')
    place = resolve({ kind: 'development', appData, env, home })
  } catch {
    return { ok: false, verdict: 'location' }
  }
  const a = assess(place.root, { kind: 'development', schema: manifest.schema })
  return { ok: ['absent', 'fresh', 'compatible'].includes(a.verdict), verdict: a.verdict, root: place.root }
}

module.exports = { decide, recheck, holding, notice, selectable, profileOf, confirmed, uncertain }
