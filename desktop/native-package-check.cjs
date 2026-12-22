'use strict'

// Main process only. Before the app selects its
// packaged native crew bridge, check that the one file it would select is the
// file this build pinned, sitting where packaging put it, in a place nobody
// else can write. It reads and hashes the file; it never loads or runs it.
//
// Inputs are trusted by contract: main passes the package root it owns
// (process.resourcesPath in a packaged app) and the digest compiled into this
// build. The file name is fixed here. Nothing is taken from the environment,
// the renderer, the file's neighbours or any sidecar such as a .sha256 file.
//
// It fails closed. A missing, malformed, substituted, linked, aliased,
// oversized or non-regular file, a root or file that another user could
// write, or unsafe ownership anywhere on the path is a refusal, never a
// fallback.
//
// What it cannot promise:
// - Replacement after the check. Once checkBridge returns, anyone who can
//   write the package root or its parent can still swap the file before it is
//   loaded. The result carries the file's identity (dev, ino, size, mtimeMs,
//   ctimeMs) so the loader can compare again just before loading, but only
//   loading from the checked file itself would close that gap, and Node offers
//   no way to load from an open descriptor.
// - Same-user writes. A process running as this macOS user can write the root
//   and the file. The check stops other users, not this one. It is not a
//   substitute for code signing.
// - Signing. It does not ask whether the file or the app is signed, notarized
//   or sealed; macOS and the app's signature do that at load time.
// - Ancestors. Every directory above the root must be owned by this user or
//   root and writable by neither group nor others, with two exact exceptions:
//   /Applications owned by root:admin (uid 0, gid 80) and writable by that
//   group alone, and /private/tmp owned by root and sticky, for temporary
//   fixtures. Any other writable or sticky folder is refused. An admin can
//   still rename a bundle within /Applications between the check and the load.
// - Anything beyond POSIX owner, group and mode bits. Access control lists,
//   file flags and extended attributes can grant or deny access these bits do
//   not show, and the check cannot see them. Nor can it attest a signature, or
//   that the file macOS maps at load time is the one it hashed.
// - The pinned digest itself. It is only as good as the build that compiled
//   it in.

const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')

const BRIDGE = 'crew_bridge.node'
const MAX_BYTES = 64 * 1024 * 1024
const CHUNK = 1024 * 1024
const DIGEST = /^[0-9a-f]{64}$/

const plain = x => x !== null && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype

class Refused extends Error { constructor(code, at) { super(code); this.code = code; this.at = at } }
const refuse = (code, at) => { throw new Refused(code, at) }

// The only folders above the root that others may write, by exact name.
const ADMIN_GID = 80
function sharedFolder(dir, st) {
  if (dir === '/Applications') return st.uid === 0 && st.gid === ADMIN_GID && (st.mode & 0o7022) === 0o020
  if (dir === '/private/tmp') return st.uid === 0 && (st.mode & 0o1000) !== 0
  return false
}

// A filesystem call whose failure is a refusal at `at`, never an exception.
function attempt(at, call) {
  try { return call() } catch (e) {
    if (e instanceof Refused) throw e
    refuse(({ ENOENT: 'missing', ENOTDIR: 'not_directory', ELOOP: 'aliased' })[e && e.code] || 'unreadable', at)
  }
}

// checkBridge({ root, digest }) → frozen
//   { ok: true, path, digest, size, dev, ino, mtimeMs, ctimeMs }
//   { ok: false, code, at }
// code: bad_input | missing | aliased | not_directory | not_file | unsafe_owner |
//       writable | unsafe_mode | empty | too_large | changed | mismatch | unreadable
// at:   input | ancestor | root | file | unknown (an unexpected exception)
// It never throws.
function checkBridge(input) {
  try {
    return Object.freeze({ ok: true, ...check(input) })
  } catch (e) {
    return Object.freeze(e instanceof Refused ? { ok: false, code: e.code, at: e.at } : { ok: false, code: 'unreadable', at: 'unknown' })
  }
}

function protectedRoot(root) {
  const me = process.getuid()
  const owned = uid => uid === me || uid === 0
  // The root by its one true name: no link, no case or other alias anywhere on the way.
  if (attempt('root', () => fs.realpathSync.native(root)) !== root) refuse('aliased', 'root')
  for (let dir = path.dirname(root); ; dir = path.dirname(dir)) {
    const st = attempt('ancestor', () => fs.lstatSync(dir))
    if (!st.isDirectory()) refuse('not_directory', 'ancestor')
    if (!owned(st.uid)) refuse('unsafe_owner', 'ancestor')
    if ((st.mode & 0o022) && !sharedFolder(dir, st)) refuse('writable', 'ancestor')
    if (dir === path.dirname(dir)) break
  }
  const rs = attempt('root', () => fs.lstatSync(root))
  if (!rs.isDirectory()) refuse('not_directory', 'root')
  if (!owned(rs.uid)) refuse('unsafe_owner', 'root')
  if (rs.mode & 0o022) refuse('writable', 'root')

}

function check(input) {
  if (!plain(input) || Object.keys(input).sort().join() !== 'digest,root') refuse('bad_input', 'input')
  const { root, digest } = input
  if (typeof root !== 'string' || root.includes('\0') || !path.isAbsolute(root) || path.normalize(root) !== root ||
    root === '/' || root.endsWith('/')) refuse('bad_input', 'root')
  if (typeof digest !== 'string' || !DIGEST.test(digest)) refuse('bad_input', 'input')

  const me = process.getuid()
  const owned = uid => uid === me || uid === 0

  protectedRoot(root)
  const file = path.join(root, BRIDGE)
  const ls = attempt('file', () => fs.lstatSync(file))
  if (ls.isSymbolicLink()) refuse('aliased', 'file')
  if (!ls.isFile()) refuse('not_file', 'file')
  if (attempt('file', () => fs.realpathSync.native(file)) !== file) refuse('aliased', 'file')

  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants
  const fd = attempt('file', () => fs.openSync(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK))
  try {
    const st = attempt('file', () => fs.fstatSync(fd))
    if (st.dev !== ls.dev || st.ino !== ls.ino) refuse('changed', 'file')
    if (st.nlink !== 1) refuse('aliased', 'file')
    if (!owned(st.uid)) refuse('unsafe_owner', 'file')
    if (st.mode & 0o022) refuse('writable', 'file')
    if (st.mode & 0o7000) refuse('unsafe_mode', 'file')
    if (st.size === 0) refuse('empty', 'file')
    if (st.size > MAX_BYTES) refuse('too_large', 'file')

    // Bounded: never more than size + 1 bytes, so a file that grows is caught, not followed.
    const hash = createHash('sha256')
    const buf = Buffer.alloc(Math.min(CHUNK, st.size + 1))
    let total = 0
    for (;;) {
      const n = attempt('file', () => fs.readSync(fd, buf, 0, Math.min(buf.length, st.size + 1 - total), total))
      if (n === 0) break
      total += n
      hash.update(buf.subarray(0, n))
    }
    if (total !== st.size) refuse('changed', 'file')

    // The name still holds this same file, unchanged since it was opened.
    const again = attempt('file', () => fs.lstatSync(file))
    if (again.dev !== st.dev || again.ino !== st.ino || again.size !== st.size ||
      again.mtimeMs !== st.mtimeMs || again.ctimeMs !== st.ctimeMs) refuse('changed', 'file')

    if (hash.digest('hex') !== digest) refuse('mismatch', 'file')
    return { path: file, digest, size: st.size, dev: st.dev, ino: st.ino, mtimeMs: st.mtimeMs, ctimeMs: st.ctimeMs }
  } finally {
    fs.closeSync(fd)
  }
}

module.exports = { protectedRoot, checkBridge, BRIDGE, MAX_BYTES }
