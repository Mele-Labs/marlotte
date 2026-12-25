'use strict'
// The owner's own presses in this app, so what the Engine holds under the owner's name can be told from what was
// pressed here. The app writes them (sitting.cjs), and First mate's tools read them before a step starts
// (tools-server.cjs). `pressed` is the one test of whether they pressed something, on those words.
// This tells apart, it does not protect. A program running as the owner can add a line here and have its own words
// count as theirs, as one that can read the owner's credential can record in their name.
//
// Each press is its key and a digest of its words, one to a line. Two kinds of line stand beside them: `for`, the kind
// of entry a press was for and the one it answers, and `saw`, the result on show at an accept and what its step asked
// for. They are lines of their own, so a build from before them still reads the press.
// A `go` line says the crew may start on an approved plan by itself (handover.cjs): the approval's key, and the step the
// owner pressed Start on, or null when they approved the plan in a build that says so, with when. `again`
// says they had taken the step back. Without such a line, nobody starts.
// An `in` line says the app may put accepted work into the project once (merge.cjs): the acceptance's key and when. It is
// written with the press on Accept, and with each press to try again, and names the Voyage. An `out` line says the owner left it
// out instead, and a `there` line that they said it is in the project, when Git can't tell, and when. The last of the three holds.
// A `shut` line says they pressed to close a Voyage or open it again, for First mate to be told: the press's key, the Voyage, which
// and when. It is written before the Engine is asked, and an `unshut` line takes it back when that press surely did nothing.
const { join } = require('node:path'), { createHash } = require('node:crypto')
const files = require('./private-files.cjs')

const OWNER = 'person:owner'
// From this line on, the app gives First mate what was decided.
const TOLD = ['told']
const fileIn = folder => join(folder, 'presses-v1.jsonl')
const proof = ({ key, body }) => JSON.stringify([key, createHash('sha256').update(String(body.resolution ?? body.judgment ?? body.reason ?? body.status)).digest('hex')])
const targetOf = x => x.kind + ' ' + (['decision', 'voyage'].includes(x.kind) ? x.supersedes : x.body.handback ?? x.body.assignment)

// What the file's text says. `add` takes one more of its lines, as the app writes it.
function parse(text) {
  const lines = new Set(), told = new Set(), meant = new Map(), shown = new Map(), goes = new Map(), ins = new Map(), within = new Map(), outs = new Set(), there = new Map(), shuts = new Map()
  // Each `go` has its number, so what came after the owner's Stop is told by order and not by the clock (own-start.cjs).
  let latest = 0
  function add(line) {
    const [kind, key, target, step, again] = line // `step` is the time in a `go` line
    if (kind === 'for') return void meant.set(key, target)
    if (kind === 'go') return void goes.set(key, [...(goes.get(key) ?? []), { step: target ?? null, at: step, n: ++latest, ...(again ? { again } : {}) }])
    if (kind === 'in') { ins.set(key, target); outs.delete(key); there.delete(key); if (step) within.set(key, step); return }
    if (kind === 'out') { outs.add(key); return void there.delete(key) }
    if (kind === 'there') { there.set(key, target); return void outs.delete(key) }
    if (kind === 'shut') return void shuts.set(key, { key, voyage: target, action: step, at: again })
    if (kind === 'unshut') return void shuts.delete(key)
    if (kind === 'saw') return void shown.set(key, [...(shown.get(key) ?? []), { handback: target, step: step ?? undefined }])
    const said = JSON.stringify(line)
    lines.add(said)
    if (lines.has(JSON.stringify(TOLD))) told.add(said)
  }
  for (const line of text.split('\n')) if (line) try { add(JSON.parse(line)) } catch { /* cut off */ }
  return { lines, meant, add, telling: () => lines.has(JSON.stringify(TOLD)), told: entry => told.has(proof(entry)),
    pressed: entry => entry.caller === OWNER && lines.has(proof(entry)) && (!meant.has(entry.key) || meant.get(entry.key) === targetOf(entry)),
    saw: entry => shown.get(entry.key) ?? [], goes: entry => goes.get(entry.key) ?? [], latest: at => at ? Math.max(0, ...[...goes.values()].flat().filter(g => !(Date.parse(g.at) > Date.parse(at))).map(g => g.n)) : latest, ins: entry => ins.get(entry.key), outs: entry => outs.has(entry.key), there: entry => there.get(entry.key), within: () => [...within], shuts: () => [...new Map([...shuts.values()].map(x => [x.voyage, x])).values()] }
}
// Adds a line. One that failed may be there in part, which would spoil the next.
function adds(file) {
  let part = false
  return line => { if (part) files.append(file, ''); part = true; files.append(file, line); part = false }
}
// What the owner's presses let start and let into the project, as the lines above say. `keep` writes one more, and `first`
// does so before it counts, or throws.
function lets(book, keep, first) {
  const now = () => new Date().toISOString()
  return { goes: book.goes, latest: book.latest, ins: book.ins, outs: book.outs, there: book.there, within: book.within, shuts: book.shuts,
    // Gives what takes it back, unless an earlier press with this key wrote it, which may have been heard.
    shut(key, voyage, action) { if (book.shuts().some(x => x.key === key)) return () => {}; keep(['shut', key, voyage, action, now()]); return () => keep(['unshut', key]) },
    go: (key, step = null, again = false) => keep(['go', key, step, now(), ...(again ? [true] : [])]),
    letIn: (key, voyage) => keep(['in', key, now(), voyage]),
    keepOut: key => keep(['out', key, now()]),
    sayThere: key => first(['there', key, now()]) }
}
// Whether an entry is one of them. With no file, or none that can be read, none is.
const read = folder => book(folder).pressed
function book(folder) {
  try { return parse(files.readText(fileIn(folder))) } catch { return parse('') }
}
// Decisions name who they wait on in free text. The owner, or a person caller, is the owner.
const owner = w => w === 'owner' || (typeof w === 'string' && w.startsWith('person:'))
// Sent, and may still reach the journal though it no longer counts: found stale, or cut off by a stop.
const late = a => a.tried && (a.state === 'stale' || a.reason === 'interrupted')
// The assignment a step's page offers: the one deciding the step.
const answerable = (view, target) => view?.steps?.map(x => x.assignment).find(a => a?.entry === target)
// What the journal shown says settled the target of one shown as not recorded: its own send may have landed.
const settling = (a, view) => {
  if (!(a.state === 'refused' || (late(a) && a.reason !== 'earlier_recorded')) || a.input.voyage !== view?.voyage?.slug) return
  if (a.input.kind === 'decision') return view.decisions.some(d => d.entry === a.target && owner(d.waiting)) ? undefined : 'closed'
  const x = answerable(view, a.target)
  if (!x?.handback) return 'gone'
  return x.accepted?.own || (a.input.kind === 'return' && x.final) ? 'accepted' : x.handback.returned ? 'returned' : x.handback.entry !== a.handback ? x.handback.entry : undefined
}

module.exports = { owner, late, answerable, book, settling, TOLD, adds, fileIn, lets, parse, proof, read, targetOf }
