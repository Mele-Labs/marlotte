'use strict'
// A Mission's name as it was given. The Engine keeps a Mission only as the short id in its Voyages' scope, so the entry
// that starts a Voyage carries the name among its refs, as one of the app's own addresses: marlotte:mission-name/NAME.
// The newest in any of the Mission's Voyages is its name, so another name is only another ref. A later entry with none
// changes nothing. With no name anywhere, the page makes words of the id.
const NAME = /^marlotte:mission-name\/([^/]+)$/, SCOPE = /^mission:(.+)$/
// The Engine's most for one ref.
const REF = 1024
const flat = s => s.replace(/\s+/g, ' ').trim()
// Nothing for the id itself, which is how `voyages` names a Mission: nobody gave it that name.
function write(name, id) {
  const said = flat(String(name).toWellFormed()), ref = { kind: 'url', id: 'marlotte:mission-name/' + encodeURIComponent(said) }
  return said === id || ref.id.length > REF ? {} : { refs: [ref] }
}
function read(ref) {
  const said = ref?.kind === 'url' && NAME.exec(ref.id)?.[1]
  if (said) try { return flat(decodeURIComponent(said)) || undefined } catch { /* not one of ours */ }
}
// By the Engine's own order. Its times are whole seconds, and two names can come in the same one.
const newest = all => all.flatMap(e => e.kind === 'voyage' ? (e.refs ?? []).flatMap(r => read(r) ? { name: read(r), seq: e.seq } : []) : []).at(-1)

// What the Voyages read so far say. `mark` is what a listed one is known by until it changes, and `recheck` how long one
// that couldn't be read is left alone.
function open({ mark, recheck }) {
  const known = new Map(), seen = new Map()
  return {
    // One was read, or couldn't be: then what it said before still holds.
    read(v, all) { if (all) known.set(v.slug, newest(all)); seen.set(v.slug, { mark: mark(v), ...(all ? {} : { failed: Date.now() }) }) },
    // One that isn't open is read for this alone, once for each change.
    due: (rows, shown) => rows.find(v => { const was = seen.get(v.slug); return v.slug !== shown && v.status !== 'open' && SCOPE.test(v.scope) && (was?.mark !== mark(v) || was.failed && Date.now() - was.failed >= recheck) }),
    // The list with each Mission's name on its Voyages. `all` is the journal of the one shown.
    on(list, shown, all) {
      if (all) known.set(shown, newest(all))
      const names = new Map()
      for (const v of list ?? []) { const mine = known.get(v.slug), was = names.get(v.scope); if (mine && SCOPE.test(v.scope) && !(was?.seq > mine.seq)) names.set(v.scope, mine) }
      return list?.map(v => names.has(v.scope) ? { ...v, missionTitle: names.get(v.scope).name } : v)
    },
  }
}
module.exports = { write, read, open }
