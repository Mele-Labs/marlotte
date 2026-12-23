// Which profile this build may open, decided before Electron uses any data
// path. Plain Node with no Electron, so every decision here is portable.
//
// development  The persistent profile. Resolved at run time, created only
//              by identify, and opened only when identify says compatible.
// preview,     Disposable profiles under the packaging slot's base, kept in
// test         the folder the slot names (dev, preview or test). Harnesses
//              seed control files there before launch, so these roots may
//              carry no identity. When one is present it must be compatible
//              with this build's kind and schema. Their location is still
//              checked against protected data.
//
// Nothing here imports, copies or reads a profile under /private/tmp into
// the persistent profile.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { resolve, guarded } = require('./location.cjs')
const { identify, assess, directory, kinds } = require('./profile.cjs')

// The second is where scripts/try-marlotte keeps the owner's trial: macOS clears /private/tmp.
const disposableBase = /^(?:\/private\/tmp\/d21-[\w-]+|\/Users\/[^/]+\/\.marlotte-trial\/d21-crew-[\w-]+)$/
// Confirmed: the identity was read and this build must not use it.
const confirmed = ['wrong-kind', 'refuse-newer-data', 'migration-required', 'unknown-format']
// Uncertain: the profile could not be established. It may be intact.
const uncertain = ['unreadable', 'unsafe', 'unrecognized', 'unavailable', 'interrupted', 'location']
const pendingPrefix = 'profile.pending-'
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

// The root is used by its literal path, so its parent must be a real path:
// a folder created through a link would then fail its own check.
function realParent(root) {
  try {
    const parent = path.dirname(root)
    return fs.realpathSync(parent) === parent
  } catch {
    return false
  }
}
// A private directory owned by this user, reached by its real path. Read only.
function privateFolder(dir) {
  try {
    const st = fs.lstatSync(dir)
    return st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077) && fs.realpathSync(dir) === dir
  } catch {
    return false
  }
}

// A disposable root, read only: identity-free harness roots are allowed; an
// identity that is present must be compatible with this build.
function disposable(root, expected) {
  if (!realParent(root)) return refusal('location', root)
  if (!privateFolder(root)) return refusal('unsafe', root)
  let names
  try {
    names = fs.readdirSync(root)
  } catch {
    return refusal('unsafe', root)
  }
  if (!names.some((n) => n === 'profile' || n.startsWith(pendingPrefix)))
    return { ok: true, kind: expected.kind, root, persistent: false, identity: null }
  let a
  try {
    a = assess(root, expected)
  } catch {
    return refusal('unavailable', root)
  }
  // Pending scratch with no identity is an identity that never completed.
  if (a.verdict !== 'compatible') return refusal(a.verdict === 'fresh' ? 'unreadable' : a.verdict, root)
  return { ok: true, kind: expected.kind, root, persistent: false, identity: a.identity }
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
    if (!basePattern.test(p.base) || !realParent(place.root)) return refusal('location', place.root)
    // The existing contract: create the slot folder if needed, never an identity.
    try {
      directory(place.root)
    } catch {
      return refusal('unsafe', place.root)
    }
    return disposable(place.root, { kind: p.kind, schema: p.schema })
  }
  const parentIsReal = () => realParent(place.root)
  if (!parentIsReal()) return refusal('location', place.root)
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
// The identity, or its absence for a disposable root, must be the one decide saw.
function recheck(decision, schema) {
  if (!decision.ok) return decision
  if (!decision.persistent) {
    let now
    try {
      now = disposable(decision.root, { kind: decision.kind, schema })
    } catch {
      return refusal('unavailable', decision.root)
    }
    if (!now.ok) return now
    if ((now.identity && now.identity.id) !== (decision.identity && decision.identity.id)) return refusal('unreadable', decision.root)
    return decision
  }
  if (!realParent(decision.root)) return refusal('location', decision.root)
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
// A holding folder can be reused only while it is still private, real and
// outside protected data.
function heldSafely(dir, { appData, home = os.homedir(), env = process.env } = {}) {
  try {
    return typeof dir === 'string' && privateFolder(dir) && !guarded(dir, { appData, home, env })
  } catch {
    return false
  }
}

// A holding folder's identity, taken when this process creates it. Only a
// folder that still has this identity is this process's to remove.
function pin(dir) {
  const st = fs.lstatSync(dir)
  return { dev: st.dev, ino: st.ino }
}
function same(dir, p) {
  try {
    const st = fs.lstatSync(dir)
    return !!p && st.isDirectory() && !st.isSymbolicLink() && st.dev === p.dev && st.ino === p.ino
  } catch {
    return false
  }
}
// Remove a holding folder only when it is still the private folder this
// process created, outside protected data. It is first renamed to a private
// name and checked again there, so a folder swapped in between the check
// and the removal is put back, never deleted. Anything that cannot be
// verified is preserved. Returns { removed, at }: at is where a preserved
// folder now is, which is the aside name if it could not be put back.
function release(dir, p, where) {
  if (!same(dir, p) || !heldSafely(dir, where)) return { removed: false, at: dir }
  const aside = dir + '.release-' + require('node:crypto').randomBytes(8).toString('hex')
  try {
    fs.renameSync(dir, aside)
  } catch {
    return { removed: false, at: dir }
  }
  if (!same(aside, p)) {
    try {
      fs.renameSync(aside, dir)
      return { removed: false, at: dir }
    } catch {
      return { removed: false, at: aside }
    }
  }
  try {
    fs.rmSync(aside, { recursive: true, force: true })
    return { removed: true, at: aside }
  } catch {
    return { removed: false, at: aside }
  }
}

// The startup sequence, without Electron. `paths(dir)` points Chromium's
// data paths at dir; `lock` and `unlock` take and release single-instance
// ownership. Returns what the host must do next:
//   { action: 'open', root, holding }       open root
//   { action: 'refuse', outcome, holding }  show the notice
//   { action: 'exit', code, holding, diagnostic }  exit now, no notice
// and `cleanup()`, which the host calls once Chromium no longer uses the
// holding folder. It removes only holding folders this sequence created
// and can still verify, and preserves every other folder.
// A diagnostic names only the verdict, certainty and stage: never a path.
function launch({ pkg, where, paths, lock, unlock, hold = () => holding(where), held = (dir) => heldSafely(dir, where), decideWith = decide }) {
  const owned = []
  const cleanup = () => {
    const result = { removed: [], preserved: [] }
    for (const { dir, pin: p } of owned.splice(0)) {
      const r = release(dir, p, where)
      if (r.removed) result.removed.push(dir)
      else result.preserved.push(r.at)
    }
    return result
  }
  const done = (plan) => ({ ...plan, cleanup })
  // A new holding folder, with its identity recorded at creation.
  const make = () => {
    const dir = hold()
    let p
    try {
      p = pin(dir)
    } catch {
      owned.push({ dir, pin: null })
      throw Error('holding folder vanished')
    }
    owned.push({ dir, pin: p })
    return dir
  }
  // Reusable only while it is still the same safe folder.
  const verified = (dir) => {
    const entry = owned.find((o) => o.dir === dir)
    return !!entry && same(dir, entry.pin) && held(dir)
  }
  const stop = (stage, h) => done({ action: 'exit', code: 4, holding: h, diagnostic: { refused: 'unavailable', certainty: 'uncertain', stage } })
  let h
  try {
    h = make()
  } catch {
    // Electron's default data folder is the profile itself, so nothing may run.
    return stop('initial')
  }
  paths(h)
  const d = decideWith(pkg, where)
  if (!d.ok) {
    // Show the notice from the same holding folder only while it is still
    // the one this process made; otherwise from a new one.
    if (verified(h)) return done({ action: 'refuse', outcome: d, holding: h })
    let next
    try {
      next = make()
    } catch {
      return stop('before-lock', h)
    }
    paths(next)
    return done({ action: 'refuse', outcome: d, holding: next })
  }
  paths(d.root)
  // Exclusive ownership is taken only in a verified profile.
  if (!lock()) {
    paths(h)
    return done({ action: 'exit', code: 0, holding: h })
  }
  const r = recheck(d, pkg.schema)
  if (r.ok) return done({ action: 'open', root: r.root, holding: h })
  // Release ownership, then move Chromium back out of the refused profile,
  // reusing the holding folder only while it is still the same safe folder.
  unlock()
  if (verified(h)) {
    paths(h)
    return done({ action: 'refuse', outcome: r, holding: h })
  }
  let next
  try {
    next = make()
  } catch {
    return stop('after-lock', h)
  }
  paths(next)
  return done({ action: 'refuse', outcome: r, holding: next })
}

// The refusal notice. Quit is the only action, so it is also the default and
// the cancel action. Wording separates a confirmed mismatch from a profile
// that could not be checked. It states only what the verdict establishes,
// and offers no remedy.
function notice(decision, home = os.homedir()) {
  const where = decision.root
    ? '\n\n' + (decision.root.startsWith(home + path.sep) ? '~' + decision.root.slice(home.length) : decision.root)
    : ''
  const stopped = 'Startup stopped before your workspace opened.'
  const reasons = {
    'refuse-newer-data': 'Your data was saved by a newer version of Marlotte Development.',
    'migration-required': "Your data was saved by an earlier version that this version can't update.",
    'unknown-format': "Your data uses a format this version doesn't recognize.",
    'wrong-kind': 'This data folder belongs to a different build of Marlotte Development.',
    unrecognized: "The data folder contains files that Marlotte Development can't identify.",
    unreadable: "The file that identifies your data couldn't be verified.",
    unsafe: "The data folder didn't pass a safety check.",
    unavailable: "The data folder couldn't be prepared.",
    interrupted: 'The data folder changed while it was being checked.',
    location: "The data folder's location couldn't be confirmed.",
  }
  const message = decision.certainty === 'confirmed'
    ? "Marlotte Development can't use your data"
    : "Marlotte Development couldn't check its data folder"
  return {
    type: 'warning',
    message,
    detail: reasons[decision.verdict] + ' ' + stopped + where,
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
  // The same parent and pending-entry rules as startup.
  if (!realParent(place.root)) return { ok: false, verdict: 'location', root: place.root }
  let a
  try {
    a = assess(place.root, { kind: 'development', schema: manifest.schema })
  } catch {
    return { ok: false, verdict: 'unavailable', root: place.root }
  }
  return { ok: ['absent', 'fresh', 'compatible'].includes(a.verdict), verdict: a.verdict, root: place.root }
}

module.exports = { disposableBase, decide, recheck, holding, heldSafely, release, launch, notice, selectable, profileOf, confirmed, uncertain }
