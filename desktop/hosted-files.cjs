'use strict'

// Filesystem guard for the pilot on macOS. This is an extra restriction on
// the entire process tree, including helpers outside a harness's tool runner.
// The CLI guard adds no network restrictions. Both retain tool checks.
// All runtime paths are sandbox parameters. Only fixed filters and generated
// argument indices enter the profile text.
const { dirname, join } = require('node:path')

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

function profileFor(plan, offline) {
  if (process.platform !== 'darwin') throw Error('Hosted filesystem unavailable')
  const { fleetHome, hostDir, locks, token, files, writeProtected } = plan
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
  const over = above([...hidden, ...writeProtected])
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
    // under them, and a disk mounted there would stand in for it, so neither is allowed. What is in those
    // folders can still be made, moved and removed.
    '(deny file-write-unlink ' + rules(over, 'literal') + ')',
    '(deny file-mount ' + rules([...hidden, ...writeProtected], 'subpath') + ' ' + rules(over, 'literal') + ')',
  ].join('\n')
  return { binary: '/usr/bin/sandbox-exec', argv: [...args, '-p', profile, plan.binary, ...plan.argv] }
}

module.exports = { hostedFiles, offlineWorkerFiles }
