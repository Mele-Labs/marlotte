'use strict'
// What the owner has to hear of their data, kept in `<base>/To tell` from before the work it tells of is done until they
// closed it. Killed in between, the next start shows it, perhaps a second time. Its file's name says enough for an alert when
// the rest can't be read: `back` for data that was put back or `move` for work that was moved, when, and from which copy.
const fs = require('node:fs')
const path = require('node:path')
const { when, unread } = require('./keeper-words.cjs')

const NAME = /^(back|move)-(?:(\d{4}-\d\d-\d\dT[\d-]+Z)-)?(copy-\d{6}-[\dTZ-]+)\.json$/

/** `write` and `sync` are the keeper's, and `say` is for the log. Nothing here throws: what can't be kept is told once. */
function alerts({ base, copies, write, sync, say }) {
  const dir = path.join(base, 'To tell'), memory = new Map()
  const parts = id => { const [, kind, stamp, copy] = NAME.exec(id) ?? []; return { kind, copy, aside: stamp && path.join(base, 'Set aside', stamp) } }
  const read = id => {
    try {
      const value = JSON.parse(fs.readFileSync(path.join(dir, id), 'utf8'))
      if (typeof value.going === 'string' || typeof value.one?.title === 'string' && typeof value.one.message === 'string') return value
      throw Error('it has no words')
    } catch (error) { say(`What the owner has to hear can’t be read in ${path.join(dir, id)}: ${error.message}`) }
  }
  function ids() {
    try { return fs.readdirSync(dir).filter(id => NAME.test(id)).sort() } catch (error) {
      if (error.code === 'ENOENT') return []
      say(`What the owner has to hear can’t be read in ${dir}: ${error.message}`)
    }
  }
  /** Keeps `one` for them. `going` is what was wrong with the data, for as long as it isn’t back. */
  function put({ kind, copy, aside }, one, going) {
    const id = [kind, aside && path.basename(aside), copy].filter(Boolean).join('-') + '.json', file = path.join(dir, id), part = file + '.part'
    try {
      const fresh = !fs.existsSync(dir)
      fs.rmSync(part, { force: true })
      write(part, JSON.stringify({ one, going }))
      fs.renameSync(part, file)
      sync(dir)
      if (fresh) sync(base)
      memory.delete(id)
    } catch (error) { say(`What the owner has to hear wasn’t kept: ${error.message}`); if (one) memory.set(id, one) }
  }
  function closed(id) {
    memory.delete(id)
    if (!NAME.test(id)) return
    try { fs.rmSync(path.join(dir, id), { recursive: true, force: true }); sync(dir) } catch (error) { say(`${id} is still there, so it will be shown again: ${error.message}`) }
  }
  /** Data that was being put back when that was cut off. One that can't be read may be that too. */
  function begun() {
    for (const id of (ids() ?? []).reverse()) {
      const at = parts(id), value = at.kind === 'back' && at.aside ? read(id) ?? { going: 'is gone', lost: true } : undefined
      if (value?.going) return { ...at, id, ...value }
    }
  }
  /** All of it, each with the `id` that `closed` takes. */
  function all() {
    const found = ids(), there = file => file && fs.existsSync(file) ? file : undefined
    const kept = (found ?? []).map(id => {
      const value = read(id), { kind, aside, copy } = parts(id), one = value?.one
      // A time that was today's may be yesterday's by now.
      if (one) return { ...one, id, message: one.time ? one.message.replace(one.time, () => when(new Date(one.at))) : one.message }
      return { id, ...unread({ kind: value ? undefined : kind, aside: there(aside), copy: there(path.join(copies, copy)) }) }
    })
    return [...found ? [] : [{ id: '', ...unread({}) }], ...kept, ...[...memory].map(([id, one]) => ({ ...one, id }))]
  }
  return { put, closed, begun, all }
}

module.exports = { alerts }
