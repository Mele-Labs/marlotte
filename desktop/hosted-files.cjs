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

// A conversation with no tools (talk). The program keeps its login and its provider. It can't read or
// write the project, its copy, or anything of Marlotte's, and can't connect to the Engine.
function talkFiles(plan) { return profileFor(plan, false, [plan.project, plan.worktree]) }

function profileFor(plan, offline, talk) {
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
  const readable = files.map(f => f.file)
  if (offline) {
    if (readable.some(path => dirname(path) !== hostDir || path === token)) throw Error('Unsafe worker file')
  } else if (!talk) readable.unshift(token)
  if (talk) hidden.push(...talk)
  const profile = [
    '(version 1)',
    '(allow default)',
    '(deny ' + (offline ? 'file-read* ' : 'file-read-data ') + rules(hidden, 'subpath') + ')',
    ...(readable.length ? ['(allow file-read-data ' + rules(readable, 'literal') + ')'] : []),
    ...(offline ? ['(deny network-outbound)'] : []),
    ...(talk ? ['(deny network-outbound ' + rules([fleetHome], 'subpath') + ')'] : []),
    '(deny file-write* ' + rules([...hidden, ...writeProtected], 'subpath') + ')',
  ].join('\n')
  return { binary: '/usr/bin/sandbox-exec', argv: [...args, '-p', profile, plan.binary, ...plan.argv] }
}

module.exports = { hostedFiles, offlineWorkerFiles, talkFiles }
