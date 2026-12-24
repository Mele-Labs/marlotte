'use strict'
// Main only. The owner's unsent words, kept on this Mac as they are written. Nothing here is sent, and
// nothing here is the Engine's record. On a Voyage they are answers and reasons for a result. In a
// conversation they are what is in the message box, for each crew member.
//
// One file of each for the Ship, in a folder of its own whose name no build changes, so
// scripts/try-marlotte can carry them to the next build with the Page drafts.
const fs = require('node:fs')
const { createHash } = require('node:crypto')
const { join } = require('node:path')
const { readJson, writeJson, saveJson, syncFolder } = require('./private-files.cjs')

const LARGEST = 4 * 1024 * 1024
const plain = x => !!x && typeof x === 'object' && !Array.isArray(x)
// `fields` by the form field they were written in. An earlier build also kept Discuss notes here, as `talk`.
// They are still on this Mac: each write carries them along, and the page isn't given them.
const voyages = { folder: 'voyage-drafts-v1', none: { fields: {} }, old: 'talk', valid: kept => plain(kept) && ['fields', 'fields,talk'].includes(Object.keys(kept).sort().join()) && plain(kept.fields) &&
  Object.values(kept.fields).every(x => typeof x === 'boolean' || typeof x === 'string') && (kept.talk === undefined || plain(kept.talk)) }
// By crew member, one record of the message box: what is in it, and in `sent` each press of Send that Claude Code
// hasn't had yet. A press takes the words and pictures out of the box and into `sent` in one write, so they are
// never in both or in neither. `asked` is set while the Engine may have it, `kept` is the Engine's id for it once
// it does, and `repeats` the message this one asks again. `held` is one pressed while a hosted role was busy, which only
// crew-host.cjs sends: `went` is the session it may have gone to. `carried` is what the owner decided elsewhere that a
// press takes to them, each by a key of its own, kept after the press has gone with the Engine's id for the message, and
// `since` is when that record began.
// `pieces` stand apart from the words in the box until it is sent: a file, something in Marlotte, or long pasted text.
// `later` is a press that waits for the turn it was made in, or `held` once only the owner sends it: after Stop, a turn
// that failed, a new conversation or a restart.
// A picture is named here and its file is below; one without a file couldn't be kept.
const ROLE = /^[a-z][a-z0-9-]{0,63}$/, FILE = /^[0-9a-f]{64}$/, ID = /^[0-9a-f-]{36}$/
const piece = x => plain(x) && ['file', 'link', 'text'].includes(x.kind) && [x.text, x.name].every(s => typeof s === 'string')
const words = d => plain(d) && typeof d.text === 'string' && (d.about === undefined || (plain(d.about) && ['kind', 'id', 'name'].every(k => typeof d.about[k] === 'string'))) &&
  (d.pieces === undefined || (Array.isArray(d.pieces) && d.pieces.length <= 20 && d.pieces.every(piece))) && (d.later === undefined || [true, 'held'].includes(d.later)) &&
  (d.pictures === undefined || (Array.isArray(d.pictures) && d.pictures.length <= 20 && d.pictures.every(p => plain(p) && typeof p.name === 'string' && (p.file === undefined || FILE.test(p.file)))))
const conversations = { folder: 'own-drafts-v1', none: {}, valid: kept => plain(kept) && Object.entries(kept).every(([role, d]) => ROLE.test(role) && words(d) &&
  (d.sent === undefined || (Array.isArray(d.sent) && d.sent.every(p => words(p) && ID.test(p.id) && !Number.isNaN(Date.parse(p.at)) && ['kept', 'repeats'].every(k => p[k] === undefined || ID.test(p[k]))))) &&
  (d.since === undefined || !Number.isNaN(Date.parse(d.since))) &&
  (d.carried === undefined || (Array.isArray(d.carried) && d.carried.every(a => plain(a) && typeof a.key === 'string' && ID.test(a.press) && (a.message === undefined || ID.test(a.message)))))) }
const PICTURE = /^data:image\/(?:png|jpeg|gif|webp);base64,([A-Za-z0-9+/=]+)$/
const picture = src => { const data = typeof src === 'string' && PICTURE.exec(src)?.[1]; return !!data && data.length < 14_000_000 }
// Each picture is a file of its own, named by what is in it and written before a record names it.
function pictures(parent) {
  const folder = join(parent, 'own-pictures-v1'), at = file => join(folder, file + '.json')
  return {
    keep(src) {
      if (!picture(src)) return false
      const file = createHash('sha256').update(src).digest('hex')
      try { if (ready(parent, folder)) { if (this.read(file) !== src) writeJson(at(file), src); return file } } catch { /* said below */ }
      return false
    },
    read(file) { try { const src = readJson(at(file)); return picture(src) ? src : undefined } catch { return undefined } },
    drop(file) { fs.rmSync(at(file), { force: true }) },
    // Any that no record names. A stop left them.
    sweep(named) { let all = []; try { all = fs.readdirSync(folder) } catch { /* none */ } for (const f of all) if (!named.has(f.slice(0, 64))) fs.rmSync(join(folder, f), { force: true }) },
  }
}
// A private folder of this name, made if there is none.
function ready(parent, folder) {
  try { fs.mkdirSync(folder, { mode: 0o700 }); syncFolder(parent) } catch (error) { if (error.code !== 'EEXIST') throw error }
  const st = fs.lstatSync(folder)
  return st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077)
}

// The report store keeps its own unsent words the same way: see report-store.cjs.
function open(parent, { folder: name, none, old, valid: fits } = voyages) {
  const valid = kept => fits(kept) && Buffer.byteLength(JSON.stringify(kept)) <= LARGEST
  const folder = join(parent, name), file = join(folder, 'drafts.json')
  function whole() {
    const { at, ...kept } = readJson(file)
    if (!Number.isSafeInteger(at) || !valid(kept)) throw Error('Unreadable drafts')
    return kept
  }
  // What an earlier build kept that this one has no place for.
  const earlier = () => { try { const kept = old && whole()[old]; return kept ? { [old]: kept } : {} } catch { return {} } }
  return {
    // Nothing kept yet is empty. A file that can't be read throws, so it is never written over.
    read() {
      try { const kept = whole(); if (old) delete kept[old]; return kept } catch (error) {
        if (error.code === 'ENOENT') return structuredClone(none)
        throw error
      }
    },
    // False when they couldn't be kept, as over a file that can't be read.
    keep(kept) {
      if (!valid(kept)) return false
      try {
        if (!ready(parent, folder)) return false
        try { whole() } catch (error) { if (error.code !== 'ENOENT') return false }
        writeJson(file, { at: Date.now(), ...earlier(), ...kept })
        return true
      } catch { return false }
    },
    // The same, without holding the app up. It throws when they couldn't be kept.
    async save(kept) {
      if (!valid(kept) || !ready(parent, folder)) throw Error('Not kept')
      await saveJson(file, { at: Date.now(), ...earlier(), ...kept })
    },
    file,
    // One that can't be read is put aside, never written over. Where it is now, or false when it couldn't be.
    aside() { const to = join(folder, `drafts-unread-${Date.now()}.json`); try { fs.renameSync(file, to); return to } catch { return false } },
    get spoiled() { try { return fs.readdirSync(folder).some(f => f.startsWith('drafts-unread-')) } catch { return false } },
  }
}
// Messages not sent were in a file that can't be read, so they are in no conversation now. Said once, as it opens.
async function lost(file) {
  const { dialog, shell } = require('electron')
  const { response } = await dialog.showMessageBox({ type: 'warning', buttons: ['OK', 'Show the File'], defaultId: 0, cancelId: 0,
    message: 'Marlotte couldn’t read the messages you hadn’t sent', detail: 'They aren’t in your conversations now. The file is still on this Mac, and Marlotte won’t change it.' })
  if (response === 1) shell.showItemInFolder(file)
}
module.exports = { open, lost, conversations, pictures, picture }
