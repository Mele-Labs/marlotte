'use strict'
// Small main-process files in an already verified private directory.
const fs = require('node:fs')
const { dirname } = require('node:path')
const { randomUUID } = require('node:crypto')
const { O_APPEND, O_CREAT, O_DIRECTORY, O_NOFOLLOW, O_NONBLOCK, O_RDONLY, O_WRONLY } = fs.constants

function checked(file, flags, action) {
  const fd = fs.openSync(file, flags | O_NOFOLLOW | O_NONBLOCK, 0o600)
  try {
    const st = fs.fstatSync(fd)
    // Legacy records can be readable inside a private folder. Never append
    // to one unless it is private and has no other name.
    const forbidden = flags === O_RDONLY ? 0o7022 : 0o7077
    if (!st.isFile() || st.nlink !== 1 || st.uid !== process.getuid() || (st.mode & forbidden)) {
      throw Error('Unsafe local record')
    }
    return action(fd)
  } finally { fs.closeSync(fd) }
}

function readJson(file) {
  return checked(file, O_RDONLY, fd => JSON.parse(fs.readFileSync(fd, 'utf8')))
}

const readText = file => checked(file, O_RDONLY, fd => fs.readFileSync(fd, 'utf8'))

function append(file, row) {
  checked(file, O_WRONLY | O_CREAT | O_APPEND, fd => fs.writeFileSync(fd, JSON.stringify(row) + '\n'))
}

function writeJson(file, value) {
  const tmp = file + '.' + randomUUID() + '.tmp'
  const fd = fs.openSync(tmp, 'wx', 0o600)
  try {
    try { fs.writeFileSync(fd, JSON.stringify(value)); fs.fsyncSync(fd) }
    finally { fs.closeSync(fd) }
    fs.renameSync(tmp, file)
  } catch (error) {
    try { fs.unlinkSync(tmp) } catch { /* never remove the destination */ }
    throw error
  }
  syncFolder(dirname(file))
}

function syncFolder(path) {
  const dir = fs.openSync(path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW)
  try { fs.fsyncSync(dir) } finally { fs.closeSync(dir) }
}

// writeJson without holding the app up. On disk once it resolves, and after a kill the file is the old one or the new one.
async function saveJson(file, value) {
  const tmp = file + '.' + randomUUID() + '.tmp', { promises } = fs, text = JSON.stringify(value)
  const to = await promises.open(tmp, 'wx', 0o600)
  try {
    try { await to.writeFile(text); await to.sync() } finally { await to.close() }
    await promises.rename(tmp, file)
  } catch (error) {
    await promises.unlink(tmp).catch(() => { /* never remove the destination */ })
    throw error
  }
  const dir = await promises.open(dirname(file), O_RDONLY | O_DIRECTORY | O_NOFOLLOW)
  try { await dir.sync() } finally { await dir.close() }
}
// The one writer of something kept in a file. `get` and `ask` see what is so. `change` is for what has happened: it is
// so at once, and on disk soon after. `ask` is for what isn't so until it is on disk, and never is when that fails.
// `write` is given what to put there. Changes that come together are one write, and all three calls resolve to
// whether everything up to them is on disk.
function writer(now, write) {
  const asked = new Set()
  let last = Promise.resolve(true), next
  const save = () => next ??= last = last.then(async () => {
    // From here on a change needs a write of its own.
    next = undefined
    const mine = [...asked]
    try {
      await write(mine.reduce((all, fn) => fn(all), now))
      // On whatever has happened meanwhile.
      now = mine.reduce((all, fn) => fn(all), now)
      return true
    } catch { return false } finally { for (const fn of mine) asked.delete(fn) }
  })
  return { get: () => now, coming: () => [...asked].reduce((all, fn) => fn(all), now), save, saved: () => next ?? last, change(fn) { now = fn(now); return save() }, ask(fn) { asked.add(fn); return save() } }
}

module.exports = { readJson, readText, append, writeJson, saveJson, writer, syncFolder }
