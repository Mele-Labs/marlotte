'use strict'
// What writes to disk in all that the owner's own Claude Code sessions load. A conversation's records go through one
// queue for each crew member (`writer` in private-files.cjs): one written beside it can be undone by the next in line,
// or be on disk before what it depends on. A new write here is refused until somebody has looked at which it is.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const CALLS = /\b(?:writeJson|saveJson|append|appendFile|appendFileSync|writeFile|writeFileSync|writeSync|createWriteStream|rename|renameSync|copyFile|copyFileSync|truncate|truncateSync|store\.keep)\(/g
const KNOWN = {
  // In the queue: the messages, then the conversation, and the message boxes in one of their own.
  'own-messages.cjs records.saveJson(file, { version: 1, count: count + 1, messages })': 'queue',
  'own-session.cjs records.saveJson(file(r.name), { version: 1, project, folder, tree': 'queue',
  'voyage-drafts.cjs saveJson(file, { at: Date.now(), ...earlier(), ...kept })': 'queue',
  // As the app opens, before the queue has anything in it.
  'own-messages.cjs fs.rename(file, to)': 'opening',
  'own-box.cjs store.keep(was)': 'opening',
  'voyage-drafts.cjs fs.renameSync(file, to)': 'opening',
  // No conversation's: pictures, what isn't sent on a Voyage, settings, the Ship's folder, his proofs and a Git index.
  'voyage-drafts.cjs writeJson(at(file), src)': 'other',
  'voyage-drafts.cjs writeJson(file, { at: Date.now(), ...earlier(), ...kept })': 'other',
  'own-session.cjs records.saveJson(settings, { apiKeyHelper': 'other',
  'own-session.cjs records.writeJson(shared, { project: real })': 'other',
  "sitting.cjs records.append(proofs, '')": 'other',
  "presses.cjs files.append(file, '')": 'other',
  'presses.cjs files.append(file, line)': 'other',
  'sitting.cjs records.writeJson(file, { version: 1, actions })': 'other',
  'work.cjs fs.copyFileSync(await git(folder': 'other',
  // The project's own files as accepted work goes in, and what says how far that is. No conversation waits on them.
  "merge.cjs fs.writeFileSync(message, words + '": 'other',
  "merge.cjs records.writeJson(join(fresh, 'by.json')": 'other',
  'merge.cjs fs.renameSync(fresh, stage)': 'other',
  'merge.cjs fs.renameSync(old, here)': 'other',
  "merge.cjs fs.copyFileSync(await at(dir, 'index'), index)": 'other',
  "merge.cjs records.writeJson(join(stage, 'note.json')": 'other',
  'merge.cjs fs.renameSync(join(top, f.path), old)': 'other',
  'merge.cjs fs.renameSync(from, here)': 'other',
  "merge.cjs if (mine) fs.renameSync(lock, await at(dir, 'index'))": 'other',
  "merge.cjs fs.renameSync(lock, await at(dir, 'index'))": 'other',
  'merge.cjs records.append(file, line); add(line)': 'other',
  'merge.cjs records.append(file, line) } catch': 'other',
  "merge.cjs records.append(file, '')": 'other',
}

test('a conversation’s records are written only through its queue', () => {
  const seen = new Set(['private-files.cjs']), left = new Set(Object.keys(KNOWN)), found = []
  const read = name => {
    if (seen.has(name)) return
    seen.add(name)
    const source = fs.readFileSync(path.join(__dirname, '..', name), 'utf8')
    for (const line of source.split('\n').filter(l => !l.trim().startsWith('//'))) for (const { index } of line.matchAll(CALLS)) {
      const known = [...left].find(k => { const [file, ...call] = k.split(' '), at = line.indexOf(call.join(' ')); return file === name && at >= 0 && at <= index && index < at + call.join(' ').length })
      if (known) left.delete(known); else found.push(`${name}: ${line.trim().slice(0, 160)}`)
    }
    for (const [, next] of source.matchAll(/require\('\.\/([a-z-]+\.cjs)'\)/g)) read(next)
  }
  read('own-session.cjs')
  assert.ok(seen.has('own-messages.cjs') && seen.has('own-box.cjs') && seen.has('comments.cjs'), 'it followed what the sessions load')
  assert.deepEqual(found, [], 'these write beside the queue. A conversation’s record goes through disk.change, disk.ask or save; anything else is named above')
  assert.deepEqual([...left], [], 'these are named above and are gone')
})
