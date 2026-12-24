'use strict'

// Filesystem guard for the pilot on macOS. This is an extra restriction on
// the entire process tree, including helpers outside a harness's tool runner.
// The CLI guard adds no network restrictions. Both retain tool checks.
// All runtime paths are sandbox parameters. Only fixed filters and generated
// argument indices enter the profile text.
const fs = require('node:fs')
const { basename, dirname, join } = require('node:path')

function hostedFiles(plan) { return profileFor(plan, false) }

// Offline broker pilot only. The worker receives no exception for the
// binding file and cannot connect to the Engine or another network service.
// This is separate from the CLI path and is never a fallback for it.
function offlineWorkerFiles(plan) { return profileFor(plan, true) }

// Every folder that holds one of these, but the root.
function above(paths) {
  const found = new Set()
  for (let path of paths) while ((path = dirname(path)) !== dirname(path)) found.add(path)
  return [...found]
}

// Where a file really is when its folder is a link. macOS matches a write by that, and a change of the link by the
// path as given, so both are named. A link to nothing throws, and the session doesn't start.
const real = path => fs.lstatSync(dirname(path), { throwIfNoEntry: false }) ? join(fs.realpathSync(dirname(path)), basename(path)) : path

function profileFor(plan, offline) {
  if (process.platform !== 'darwin') throw Error('Hosted filesystem unavailable')
  const { fleetHome, hostDir, locks, token, files } = plan
  const writeProtected = [...new Set(plan.writeProtected.flatMap(path => [path, real(path)]))]
  const hidden = [fleetHome, hostDir, locks, ...(
    plan.protectedRoots?.length ? plan.protectedRoots : [join(dirname(hostDir), 'sitting')]
  )]
  if (fleetHome.endsWith('/Fleet')) hidden.push(join(dirname(fleetHome), 'backups'))
  const args = []
  function rules(paths, filter) {
    return paths.map(value => {
      const key = 'P' + args.length
      args.push('-D', key + '=' + value)
      return '(' + filter + ' (param "' + key + '"))'
    }).join(' ')
  }
  // With none of its files there at the start, the folder of a protected one isn't held in place itself. macOS doesn't
  // tell removing a folder from renaming it, and Git removes an untracked one for `stash -u` and `clean -fd`. A session
  // can then put a folder with such a file there, as it can in a project that has no such folder.
  const filled = new Set(writeProtected.filter(path => fs.existsSync(path)).map(dirname))
  const over = above([...hidden, ...writeProtected]), held = above([...hidden, ...writeProtected.map(path => filled.has(dirname(path)) ? path : dirname(path))])
  const readable = files.map(f => f.file)
  if (offline) {
    if (readable.some(path => dirname(path) !== hostDir || path === token)) throw Error('Unsafe worker file')
  } else readable.unshift(token)
  const profile = [
    '(version 1)',
    '(allow default)',
    '(deny ' + (offline ? 'file-read* ' : 'file-read-data ') + rules(hidden, 'subpath') + ')',
    ...(readable.length ? ['(allow file-read-data ' + rules(readable, 'literal') + ')'] : []),
    ...(offline ? ['(deny network-outbound)'] : []),
    '(deny file-write* ' + rules([...hidden, ...writeProtected], 'subpath') + ')',
    // macOS matches these rules by where a file is now. Moving a folder above one would take it out from
    // under them, a clone of that folder would hold a copy no rule names, and a disk mounted there would stand
    // in for it, so none of these is allowed. What is in those folders can still be made, moved, cloned and
    // removed.
    '(deny file-write-unlink ' + rules(held, 'literal') + ')',
    '(deny file-clone ' + rules(held, 'literal') + ')',
    '(deny file-mount ' + rules([...hidden, ...writeProtected], 'subpath') + ' ' + rules(over, 'literal') + ')',
  ].join('\n')
  return { binary: '/usr/bin/sandbox-exec', argv: [...args, '-p', profile, plan.binary, ...plan.argv] }
}

module.exports = { hostedFiles, offlineWorkerFiles }
