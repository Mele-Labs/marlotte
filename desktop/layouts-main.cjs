'use strict'
// Trusted main owns the Ship and the idempotency keys. A view says which Voyage and how it is arranged.
// Nothing is kept here: the Engine has every arrangement that was saved.
const { randomUUID } = require('node:crypto')
const { isDeepStrictEqual: same } = require('node:util')
const slug = s => typeof s === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(s)
const number = n => Number.isSafeInteger(n) && n >= 0
const layout = l => l === null || (!!l && typeof l === 'object' && number(l.v) && Array.isArray(l.blocks))
const known = l => l && (l.voyage == null || slug(l.voyage)) && number(l.number) && layout(l.layout)
const row = ({ voyage, number, layout }) => ({ ...(voyage == null ? {} : { voyage }), number, layout })
// The Engine's own limit is 16 KiB for the arrangement alone.
const LARGEST = 20 * 1024

function layouts({ native, check, submit, stopped }) {
  if (typeof native.listLayouts !== 'function' || typeof native.setLayout !== 'function') return
  // For each window and Voyage, a change whose answer never came. It may have been made, so it is
  // asked for again under its own key before anything else there.
  const lost = new WeakMap()

  async function list(_, voyage) {
    if (!slug(voyage)) return { state: 'refused' }
    try {
      if (stopped()) return { state: 'unavailable' }
      check()
      const said = await native.listLayouts(voyage)
      if (said?.state !== 'ok') return { state: ['unsupported', 'refused'].includes(said?.state) ? said.state : 'unavailable' }
      if (!Array.isArray(said.list?.layouts) || !said.list.layouts.every(known)) return { state: 'unavailable' }
      return { state: 'ok', layouts: said.list.layouts.map(row) }
    } catch { return { state: 'unavailable' } }
  }

  async function send(sent) {
    let said
    try { said = await submit(() => { sent.out = true; return native.setLayout(JSON.stringify(sent.change), sent.key) }) }
    catch { return { state: sent.out ? 'unknown' : 'unavailable' } }
    if (said?.state === 'saved' || said?.state === 'conflict') return known(said.saved) ? { state: said.state, saved: row(said.saved) } : { state: 'unknown' }
    return { state: ['unavailable', 'unsupported', 'refused'].includes(said?.state) ? said.state : 'unknown' }
  }

  async function set(sender, change) {
    if (!change || Object.keys(change).some(k => !['voyage', 'base', 'layout'].includes(k)) || (change.voyage !== undefined && !slug(change.voyage)) ||
      !number(change.base) || !layout(change.layout) || Buffer.byteLength(JSON.stringify(change)) > LARGEST) return { state: 'refused' }
    if (!lost.has(sender)) lost.set(sender, new Map())
    const waiting = lost.get(sender), place = change.voyage ?? ''
    // Settles one change. It waits while nobody knows whether it was made, also when a later try never got out.
    const settle = async sent => {
      const said = await send(sent)
      if (said.state === 'unknown') waiting.set(place, sent)
      else if (said.state !== 'unavailable') waiting.delete(place)
      return said
    }
    const answer = said => said.state === 'unknown' ? { state: 'unavailable' } : said
    const before = waiting.get(place)
    if (before && same(before.change, change)) return answer(await settle(before))
    if (before) {
      const said = await settle(before)
      if (waiting.has(place)) return { state: 'unavailable' }
      // It was made after all, by this window, so this change began from it.
      if (said.state === 'saved' && change.base === before.change.base) change = { ...change, base: said.saved.number }
    }
    return answer(await settle({ change, key: randomUUID() }))
  }
  return { list, set }
}
module.exports = { layouts }
