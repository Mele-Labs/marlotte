'use strict'

// The trusted host pins ONE private directory and random token independently
// of provider profiles. Never create, reset or reclaim a missing token here.
// A process crash anywhere between the two renames leaves the probe held.
const fs = require('node:fs')
const path = require('node:path')

function check(ok) {
  if (!ok) throw Error('Account check unavailable')
}

function claimProbe(custody) {
  const {dir, token, stamp:expected} = custody
  check(typeof token === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(token))
  const ready = path.join(dir,'ready')
  const held = path.join(dir,'held')
  const flags = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW
  const stamp = st => [st.dev,st.ino].join(':')
  const owned = st => st.uid === process.getuid() && !(st.mode & 0o077)

  function inspect(file) {
    check(fs.realpathSync(dir) === dir)
    const parent = fs.lstatSync(dir)
    check(parent.isDirectory() && owned(parent))
    const entries = fs.readdirSync(dir)
    check(entries.length === 1 && entries[0] === path.basename(file))
    const st = fs.lstatSync(file)
    check(st.isFile() && owned(st) && st.nlink === 1 && st.size === token.length)
    const fd = fs.openSync(file,flags | fs.constants.O_NONBLOCK)
    try {
      check(stamp(fs.fstatSync(fd)) === stamp(st) && fs.readFileSync(fd,'utf8') === token)
    } finally {
      fs.closeSync(fd)
    }
    return [stamp(parent),stamp(st)].join('/')
  }

  function move(from,to) {
    // Competing launchers cannot both rename the same ready entry.
    fs.renameSync(from,to)
    const fd = fs.openSync(dir,flags | fs.constants.O_DIRECTORY)
    try {
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
  }

  const original = inspect(ready)
  check(original === expected)
  move(ready,held)
  check(inspect(held) === original)
  let consumed = false
  return function confirmDrain() {
    check(!consumed)
    consumed = true
    check(inspect(held) === original)
    move(held,ready)
  }
}

module.exports = { claimProbe }
