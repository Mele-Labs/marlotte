'use strict'
// What the owner has to hear of their data, kept in `<base>/To tell` from before the work it tells of is done until they
// closed it. Killed in between, the next start shows it, perhaps a second time. Its file's name says enough for an alert when
// the rest can't be read: `back` for data that was put back or `move` for work that was moved, when, whether
// there was no store, and from which copy.
const fs = require('node:fs')
const path = require('node:path')
const { UNSURE, known, unread, afresh } = require('./keeper-words.cjs')

const NAME = /^(back|move)-(?:(\d{4}-\d\d-\d\dT[\d-]+Z)-)?(gone-)?(copy-\d{6}-[\dTZ-]+)\.json$/

/** `write` and `sync` are the keeper's, and `say` is for the log. Nothing here throws: what can't be kept is told once. */
function alerts({ base, copies, write, sync, say }) {
  const dir = path.join(base, 'To tell'), memory = new Map()
  const parts = id => { const [, kind, stamp, gone, copy] = NAME.exec(id) ?? []; return { kind, copy, gone: !!gone, aside: stamp && path.join(base, 'Set aside', stamp) } }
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
  /** Keeps `one` for them. `going` is what was wrong with the data, for as long as it isn’t back. Gives its id. */
  function put({ kind, copy, aside, gone }, one, going) {
    const id = [kind, aside && path.basename(aside), gone && 'gone', copy].filter(Boolean).join('-') + '.json', file = path.join(dir, id), part = file + '.part'
    try {
      const fresh = !fs.existsSync(dir)
      fs.rmSync(part, { force: true })
      write(part, JSON.stringify({ one, going }))
      fs.renameSync(part, file)
      sync(dir)
      if (fresh) sync(base)
      memory.delete(id)
    } catch (error) { say(`What the owner has to hear wasn’t kept: ${error.message}`); if (one) memory.set(id, one) }
    return id
  }
  function closed(id) {
    memory.delete(id)
    if (!NAME.test(id)) return
    try { fs.rmSync(path.join(dir, id), { recursive: true, force: true }); sync(dir) } catch (error) { say(`${id} is still there, so it will be shown again: ${error.message}`) }
  }
  // What of the store was set aside there.
  const away = aside => { try { return fs.readdirSync(aside).filter(name => name.startsWith('fleet.sqlite')) } catch { return [] } }
  /** Data that was being put back when that was cut off, given whether the store is in its `place`. `cut` is whether that goes
   *  on, for the reason it was begun for. If not, `again` is whether nothing was done yet, so what is wrong is to be looked at
   *  anew. The word of a note alone never has whole data replaced. `lost` is one that can't be read: it may be that too. */
  function begun(place) {
    for (const id of (ids() ?? []).reverse()) {
      const at = parts(id), value = at.kind === 'back' && at.aside ? read(id) ?? { going: 'can’t be read', lost: true } : undefined
      if (!value?.going) continue
      const moved = away(at.aside), going = known(value.going) ? value.going : at.gone ? 'is gone' : UNSURE
      // The store goes last, after its -wal and -shm. With it there and another in place, putting back came to its end.
      const cut = moved.length > 0 && (!place || !moved.includes('fleet.sqlite') && going !== 'is gone')
      return { ...at, id, ...value, going, cut, again: !moved.length && !(place && value.one) }
    }
  }
  /** All of it, each with the `id` that `closed` takes. */
  function all() {
    const there = file => file && fs.existsSync(file) ? file : undefined
    const kept = (ids() ?? []).filter(id => !memory.has(id)).flatMap(id => {
      const value = read(id), { kind, aside, copy } = parts(id)
      // It was only begun, and nothing was done.
      if (value && !value.one && !away(aside).length) { closed(id); return [] }
      try { if (value?.one) return { ...afresh(value.one, there), id } } catch (error) { say(`What the owner has to hear can’t be used in ${path.join(dir, id)}: ${error.message}`) }
      return { id, ...unread({ kind, aside: there(aside), copy: there(path.join(copies, copy)) }) }
    })
    return [...kept, ...[...memory].map(([id, one]) => ({ ...one, id }))]
  }
  return { put, closed, begun, all }
}

module.exports = { alerts }
