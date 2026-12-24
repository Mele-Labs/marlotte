'use strict'
// The message box of each crew member of the owner's own Claude Code sessions (own-session.cjs), and what the owner has
// pressed Send on.
const records = require('./private-files.cjs'), drafts = require('./voyage-drafts.cjs'), { passage } = require('./own-engine.cjs')
const need = ok => { if (!ok) throw Error('Unavailable') }

// One record for each crew member (voyage-drafts.cjs), and the only place that knows whether words were sent:
// in the box they weren't, and in `sent` the owner has pressed. So nothing is in both, wherever the app stops.
module.exports = dir => {
  const KINDS = ['New Voyage', 'Mission', 'Voyage', 'Page', 'Decision', 'Result']
  const fits = about => KINDS.includes(about?.kind) && [about.id, about.name].every(s => typeof s === 'string' && s && s.length <= 500) && (about.passage === undefined || about.kind === 'Page' && passage(about.passage))
  const picked = ({ text, blocks, words, revision, behind }) => ({ text, blocks, ...(words ? { words } : {}), ...(revision ? { revision } : {}), ...(behind ? { behind } : {}) })
  const same = about => about ? { about: { kind: about.kind, id: about.id, name: about.name, ...(about.passage ? { passage: picked(about.passage) } : {}) } } : {}
  // What is in the box as the record has it. A picture is {name, file}, or {name, src} when it couldn't be kept.
  function written(text, pictures, about, pieces = []) {
    need(Array.isArray(pieces) && pieces.length <= 20 && pieces.every(x => ['file', 'link', 'text'].includes(x?.kind) && [x.text, x.name].every(s => typeof s === 'string' && s.length <= 1_000_000 && s.isWellFormed())))
    need(typeof text === 'string' && text.length <= 1_000_000 && text.isWellFormed() && Array.isArray(pictures) && pictures.length <= 20)
    need(pictures.every(p => p && typeof p.name === 'string' && p.name.length < 300) && (about === undefined || fits(about)))
    return { text, ...(pictures.length ? { pictures: pictures.map(({ name, file }) => ({ name, ...(file ? { file } : {}) })) } : {}), ...(pieces.length ? { pieces: pieces.map(({ kind, text, name }) => ({ kind, text, name })) } : {}), ...same(about) }
  }
  const store = drafts.open(dir, drafts.conversations), shots = drafts.pictures(dir)
  // Kept for the message box, and in no record yet. The one before may have had the same picture, and be done with it.
  const pasted = new Set()
  let was = {}, unread = false, shut = false
  try { was = store.read() } catch { unread = true; shut = !store.aside() }
  // The turn each of these waited for ended with the app, so now they wait for the owner.
  if (Object.values(was).some(b => b.sent?.some(p => p.later === true))) {
    was = Object.fromEntries(Object.entries(was).map(([name, b]) => [name, b.sent ? { ...b, sent: b.sent.map(p => p.later === true ? { ...p, later: 'held' } : p) } : b]))
    store.keep(was)
  }
  // The crew members with nothing kept in it when the app opened.
  const known = new Set(Object.keys(was))
  const named = all => new Set(Object.values(all).flatMap(b => [b, ...(b.sent ?? [])]).flatMap(x => x.pictures ?? []).map(p => p.file))
  if (!store.spoiled) shots.sweep(named(was))
  const boxes = records.writer(was, async all => {
    if (shut) throw Error('Not kept')
    await store.save(all)
    // Pictures nothing names any more, there or since.
    const left = new Set([...named(all), ...named(boxes.get()), ...named(boxes.coming())])
    for (const file of named(was)) if (file && !left.has(file) && !pasted.has(file)) shots.drop(file)
    was = all
  })
  const box = (r, all = boxes.get()) => all[r.name] ?? { text: '' }
  const sent = r => box(r).sent ?? []
  // All the record holds that isn't in the message box itself.
  const beyond = ({ text, pictures, about, pieces, ...rest }) => rest
  // Presses the Engine isn't known to have.
  const owing = r => sent(r).filter(p => !p.kept)
  // `put` is for what has happened since a press: true whether or not it can be written, as the key is on disk already and
  // asking about it again finds it. `onDisk` resolves to whether it is on disk, and until then it isn't so.
  const at = (r, fn) => all => ({ ...all, [r.name]: fn(box(r, all)) })
  const put = (r, fn) => boxes.change(at(r, fn)), onDisk = (r, fn) => boxes.ask(at(r, fn))
  function picture(src) { const file = shots.keep(src); if (file) pasted.add(file); return file }
  // `onDisk`, for what the owner has in the box or presses. From here the record keeps its pictures, unless it can't be written.
  async function hold(r, { pictures = [] }, fn) {
    const mine = pictures.map(p => p.file).filter(file => pasted.delete(file)), ok = await onDisk(r, fn)
    if (!ok) for (const file of mine) pasted.add(file)
    return ok
  }
  const press = (id, fn) => b => ({ ...b, sent: (b.sent ?? []).flatMap(p => p.id === id ? fn(p) ?? [] : [p]) })
  // ---- What reached them ----
  // Something the owner decided elsewhere reaches a crew member in a press. The one record of that is `carried`:
  // the key of each thing (quiz.cjs makes one of a question and its recorded answer) and the press that carries
  // it, in one write. It is kept once the press has gone: `message` is then the Engine's id for it. The owner
  // can take back one that never went. The message names its keys too (own-engine.cjs), so with this Mac's
  // record lost or written over, the Engine still says what reached them.
  const carried = r => box(r).carried ?? []
  const carriedBy = (r, { id, keys = [] }) => [...new Set([...keys, ...carried(r).filter(a => a.message === id || a.press === id).map(a => a.key)])]
  // Where each stands. Undefined until this conversation has been read, as nobody knows before that.
  function delivered(r) {
    if (!r.whole) return
    const reached = i => i?.queued ? 'waiting' : i?.unsent ? 'held' : i?.unsure ? 'unsure' : i?.unanswered === 'removed' ? 'dropped' : 'sent'
    const all = [...r.thread.flatMap(i => i.kind === 'you' ? (i.keys ?? []).map(key => [key, reached(i)]) : []), ...carried(r).map(({ key, press, message, dropped }) => {
      const left = owing(r).find(p => p.id === press), i = message && r.thread.find(i => i.id === message)
      return [key, dropped ? 'dropped' : left ? r.going.has(press) ? 'sending' : left.asked ? 'unsure' : 'not-sent' : reached(i)]
    })]
    // What reached them once has, whatever becomes of the same thing sent again.
    return { ...Object.fromEntries(all), ...Object.fromEntries(all.filter(([, how]) => how === 'sent')) }
  }
  // Its pictures as they are shown, and the names of any that weren't kept.
  function shotsOf(press) {
    const all = (press?.pictures ?? []).map(p => ({ name: p.name, src: p.file && shots.read(p.file) })), missing = all.filter(p => !p.src).map(p => p.name)
    return { ...(all.length > missing.length ? { images: all.filter(p => p.src).map(p => p.src) } : {}), ...(missing.length ? { missing } : {}) }
  }
  return { shots, picture, hold, known, unread, saved: () => boxes.saved(), box, sent, beyond, owing, put, onDisk, press, carried, carriedBy, delivered, shotsOf, written }
}
