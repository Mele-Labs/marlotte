// Where each Marlotte Development profile lives, resolved at run time.
// Resolution only computes and checks paths. It never creates, reads or
// changes profile data. The caller opens the root with profile.cjs.
//
// development  The persistent profile: <appData>/Marlotte Development.
//              On macOS appData is ~/Library/Application Support. No override.
// preview      Disposable: <base>/preview. The caller supplies the base.
// test         Disposable: <base>/test. The caller supplies the base.
//
// A disposable profile may keep the folder name its packaging slot used
// (dev, preview or test), so existing harnesses find their roots.
//
// A disposable root may never equal, contain or sit inside a protected
// location: the persistent development root, Marlotte's production data
// (<appData>/Marlotte, which holds the default Engine home) or an Engine
// home named by MARLOTTE_FLEET_HOME. The Engine finds its default home from
// HOME, not from appData, so the macOS locations under the user's home are
// protected as well, whatever appData the caller passes. Paths are compared after resolving
// links, without regard to case or Unicode normalization, because the
// default macOS volume treats such names as the same file.
const fs = require('node:fs')
const path = require('node:path')

const { kinds } = require('./profile.cjs')
const persistentName = 'Marlotte Development'
const productionName = 'Marlotte'

function refuse(reason) {
  const e = Error('profile location: ' + reason)
  e.code = 'PROFILE_LOCATION'
  return e
}

function absolute(p, what) {
  if (typeof p !== 'string' || !path.isAbsolute(p) || p.includes('\0')) throw refuse(what + ' must be an absolute path')
  return path.resolve(p)
}

// Resolve links in the longest existing ancestor, then append the rest.
// A link anywhere along an existing path cannot hide a protected target.
function real(p) {
  let head = p
  const tail = []
  for (;;) {
    try {
      return path.join(fs.realpathSync.native(head), ...tail)
    } catch (e) {
      if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw refuse('cannot inspect ' + head)
      // A dangling link has no resolvable target to compare. Refuse it.
      let link = false
      try {
        link = fs.lstatSync(head).isSymbolicLink()
      } catch {}
      if (link) throw refuse('unresolved link ' + head)
      const parent = path.dirname(head)
      if (parent === head) throw refuse('no existing ancestor for ' + p)
      tail.unshift(path.basename(head))
      head = parent
    }
  }
}

const fold = (p) => p.normalize('NFC').toLowerCase()
// True when a and b are the same path or one lies inside the other.
function overlaps(a, b) {
  const x = fold(a), y = fold(b)
  const inside = (outer, inner) => {
    const r = path.relative(outer, inner)
    return r === '' || (r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r))
  }
  return inside(x, y) || inside(y, x)
}

function productionRoots(appData, env, home) {
  const support = path.join(home, 'Library', 'Application Support')
  const roots = [path.join(appData, productionName), path.join(support, productionName)]
  if (env.MARLOTTE_FLEET_HOME) roots.push(absolute(env.MARLOTTE_FLEET_HOME, 'MARLOTTE_FLEET_HOME'))
  return roots
}
function developmentRoots(appData, home) {
  return [path.join(appData, persistentName), path.join(home, 'Library', 'Application Support', persistentName)]
}

const folders = ['dev', 'preview', 'test']

// resolve({ kind, appData, base, folder, env, home }) -> { kind, root, persistent }
// home defaults to the user's home directory and exists only for tests.
function resolve({ kind, appData, base, folder, env = process.env, home = require('node:os').homedir() } = {}) {
  if (!kinds.includes(kind)) throw refuse('unknown profile kind')
  appData = absolute(appData, 'appData')
  home = absolute(home, 'home')
  if (kind === 'development') {
    if (base !== undefined || folder !== undefined) throw refuse('the development profile has no override')
    const root = path.join(appData, persistentName)
    const resolved = real(root)
    for (const p of productionRoots(appData, env, home))
      if (overlaps(resolved, real(p))) throw refuse('development overlaps production data or an Engine home')
    return { kind, root, persistent: true }
  }
  if (folder !== undefined && !folders.includes(folder)) throw refuse('unknown folder')
  const root = path.join(absolute(base, 'base'), folder ?? kind)
  const resolved = real(root)
  for (const p of [...developmentRoots(appData, home), ...productionRoots(appData, env, home)])
    if (overlaps(resolved, real(p))) throw refuse(kind + ' overlaps protected data')
  return { kind, root, persistent: false }
}

// True when a path equals, contains or sits inside any protected location.
function guarded(p, { appData, env = process.env, home = require('node:os').homedir() } = {}) {
  appData = absolute(appData, 'appData')
  home = absolute(home, 'home')
  const resolved = real(absolute(p, 'path'))
  return [...developmentRoots(appData, home), ...productionRoots(appData, env, home)].some((q) => overlaps(resolved, real(q)))
}

module.exports = { resolve, guarded, kinds, persistentName, productionName }
