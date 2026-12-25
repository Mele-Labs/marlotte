'use strict'
// The owner closes a Voyage they accepted everything in, and opens a closed one again. It is the fourth thing this app
// records under their name (sitting.cjs has the others): a `voyage` entry that supersedes the live one, with its title and
// goal as they are and another status. Nothing else of the Voyage changes, so all of it is there when it is opened again.
//
// The page names only the Voyage and how much of its journal was on show. Whether it can close is read from the whole
// journal at the press. The key comes from the entry it supersedes, so a press whose outcome nobody saw is asked for again
// as the same one, and nothing has to be kept for it.
const { createHash } = require('node:crypto')
const acceptance = require('./acceptance.cjs')
const { owner } = require('./presses.cjs'), { keyOf } = require('./planned.cjs')
const { call, Offline, Refusal } = require('./sitting.cjs')

const STATUS = { close: 'done', reopen: 'open' }
const shut = x => ['done', 'archived'].includes(x.body.status)
const said = all => all.filter(x => x.kind === 'voyage')
const live = all => said(all).findLast(x => !all.some(y => y.supersedes === x.id))
// The entry that closed it: the first since it was last open, as a later one may only rename it.
const closing = all => { const list = said(all), open = list.findLastIndex(x => !shut(x)); return list[open + 1] }
// What still asks for the owner's word, whoever asked it.
const asks = all => all.some(x => x.kind === 'decision' && x.body.status === 'requested' && owner(x.body.waiting_on) && !all.some(y => y.supersedes === x.id))

// `read` gives a Voyage's whole journal as { all, partial }, `book` tells the owner's presses here and what was on show at
// them, `prove` keeps one (presses.cjs), and `record` asks the Engine. `shut` writes a press down for First mate
// to be told, before it is recorded, and gives what takes that back.
function open({ read, book, prove, record, shut: note = () => () => {} }) {
  let busy = Promise.resolve()
  async function press(action, voyage, through) {
    let journal
    try { journal = await read(voyage) } catch { return 'unread' }
    const { all, partial } = journal, was = live(all)
    if (partial || !was) return 'unread'
    // Recorded already, as when the last press had no answer.
    if (shut(was) === (action === 'close')) return true
    if (action === 'close' && asks(all)) return 'asks'
    // Something came since the page was drawn, so what stays open may not be what they read.
    if (action === 'close' && (all.some(x => x.seq > through) || !acceptance.open(all, book).accepted())) return 'changed'
    // The first entry fixes the scope, and no later one gives it.
    const { scope, ...body } = was.body
    const input = { voyage, kind: 'voyage', level: 'recorded', supersedes: was.id, body: { ...body, status: STATUS[action] } }
    const key = 'desktop-' + action + '-' + createHash('sha256').update(voyage + ' ' + was.id).digest('hex').slice(0, 32)
    prove({ key, input })
    const undo = note(key, voyage, action)
    for (let again = false; ; again = true) {
      try { await record(input, key); return true } catch (error) {
        if (error instanceof Refusal || error instanceof Offline && !again) undo()
        if (error instanceof Refusal) return error.code === 'already_superseded' ? 'changed' : 'refused'
        // Not reached now, though the first may have been.
        if (error instanceof Offline && !again) return 'offline'
        if (again) return 'unknown'
      }
    }
  }
  return {
    takes: action => Object.hasOwn(STATUS, action),
    act({ action, voyage, question }) {
      const through = Number(question)
      if (!Object.hasOwn(STATUS, action) || !/^[a-z0-9-]{1,64}$/.test(voyage) || !Number.isSafeInteger(through)) throw Error('Refused')
      return busy = busy.catch(() => {}).then(() => press(action, voyage, through))
    },
  }
}

// Who closed it and when, for the page, or that an open one still asks the owner something. `source` says who recorded an
// entry, as for any other.
const shown = (all, source) => { const x = closing(all); return x ? { closed: source(x) } : asks(all) ? { asksOwner: true } : {} }
// What First mate is told of each (handover.cjs), while it still holds. It asks for nothing, so it waits until they are at
// work on something. `row` is the Voyage in the list, and `since` is when this First mate started: what was pressed before that
// they read in the Voyages themselves.
const shutOrOpen = (shuts, row, since) => shuts.flatMap(({ key, voyage, action, at }) => {
  const r = row(voyage), close = action === 'close'
  return !r || !(Date.parse(at) >= Date.parse(since)) || !(close ? ['done', 'archived'] : ['open']).includes(r.status) ? [] : [[{ slug: voyage, title: r.title }, keyOf('shut', key), `The owner ${close ? 'closed a Voyage' : 'opened a Voyage again'}`,
    close ? 'Plan and start nothing more in it. Don’t open it again unless the owner asks. There is nothing to answer.' : 'The crew can go on with what the owner approved there. There is nothing to answer.']]
})
const recorder = binding => (input, key) => call(binding, 'voyage.record', input, key)

module.exports = { open, shown, shutOrOpen, recorder }
