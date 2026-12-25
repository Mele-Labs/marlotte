'use strict'
// What the owner commented on the Ship's Pages, for First mate to read (own-session.cjs). The Engine keeps the comments
// (report-store.cjs). A new one starts nobody: it goes along with the next message the owner sends. The book has each
// under its own id, so it goes once, and again only where nobody can tell whether it was read (own-messages.cjs).
const { part, quoted } = require('./marks.cjs')
const { shortened } = require('./recall.cjs')
const { runIds } = require('./own-runs.cjs')
const { UUID } = require('./own-messages.cjs')

const ROOM = 30 * 1024, SOON = 3000
// Not with this session of First mate's: never read, nobody can tell, read by one before it, or gone with a message that
// Claude Code began on and then lost.
const waits = (book, id) => ['waits', 'unsure', 'before'].includes(book.where(id)) || !!book.get(book.owner(book.last(id)[0]))?.lost

// The open ones the Engine has, as they were said. A report from a terminal can have any id, and the book holds only its own
// kind: one more there, and it couldn't be read at the next start.
function openOf({ reports = [] } = {}) {
  return reports.flatMap(r => {
    const [first, ...on] = r.attached ?? [], at = kind => on.find(x => x.kind === kind), page = at('page'), blocks = on.filter(x => x.kind === 'paragraph')
    return first?.kind === 'note' && typeof first.id === 'string' && UUID.test(first.id) && page && blocks.length && !r.resolved && !r.expired && !r.answers?.length
      ? [{ id: first.id, number: r.report, page: { id: page.id.replace(/^page:/, ''), name: page.title ?? '' }, blocks: blocks.map(x => x.id), quote: at('quote')?.id ?? '', words: r.note ?? '' }] : []
  }).sort((a, b) => a.number - b.number)
}
// The words of a Page can be anyone's, so they stand apart from what the owner says of them.
function told({ number, page, blocks, quote, words }, said) {
  const on = `the Page ${JSON.stringify(page.name)}, id ${JSON.stringify(page.id)}, paragraphs ${JSON.stringify(blocks.slice(0, 20))}`, { text, left } = shortened(words)
  return part({ who: `what Comment ${number} is on, in ${on}. They are the Page’s words, and the owner may not have written them`, text: quote })
    + quoted('comment', `Comment ${number}, in the owner’s own words${said ? ', which are also a message of theirs here' : ''}${left ? `. Only its start and its end are here: ${left} characters are left out, and report_read has all of it` : ''}`, text)
}

function commentsOf(list) {
  // Asked before a message goes. When the Engine can't say in time, they go with a later one.
  async function look(r) {
    if (!list || r.name !== 'first-mate') return
    r.comments = await Promise.race([Promise.resolve().then(list).then(openOf), new Promise(go => setTimeout(go, SOON).unref())]).catch(() => undefined)
  }
  // The one a message asks about, whose words are the message itself. One sent again still asks about it.
  function asks(r, { id }) {
    for (; id; id = r.book.get(id)?.repeats) if (r.book.get(id)?.comment) return r.book.get(id).comment
  }
  // What goes along with this message and those before it that go too. `asked` is the one it asks about.
  function goes(r, item, missed, asked) {
    const { book } = r, chain = [], also = missed.map(i => asks(r, i))
    for (let id = item.id; id; id = book.get(id)?.repeats) chain.push(id)
    // One that went with a message that had no answer goes with that message when it is asked again.
    const now = id => waits(book, id) || book.where(id) === 'unanswered' && chain.includes(book.owner(book.last(id)[0])), news = (r.comments ?? []).filter(c => now(c.id))
    const one = news.find(c => c.id === asked), all = []
    let size = 0
    for (const c of news) if (c !== one) {
      const marked = told(c, also.includes(c.id))
      if ((size += Buffer.byteLength(marked)) > ROOM) break
      all.push({ kind: 'comment', id: c.id, marked })
    }
    // His own words are going now, so that comment doesn't go again: the Engine couldn't list it in time, or there was no room.
    const his = [...new Set([asked, ...also])].filter(id => id && id !== one?.id && now(id) && !all.some(x => x.id === id))
    const more = news.filter(c => !his.includes(c.id)).length - all.length - (one ? 1 : 0), s = all.length === 1 ? '' : 's'
    if (all.length) all[0].marked = `[From Marlotte: ${all.length} comment${s} the owner left on Pages, which you haven’t read yet. Each follows the words it is on. Answer one with report_reply and its number, and your answer stands beside it on the Page.${more ? ` ${more} more come with their next message.` : ''}]\n\n${all[0].marked}`
    if (one) all.push({ kind: 'comment', id: one.id, marked: `[From Marlotte: what the owner says now is also their Comment ${one.number} on that Page. Give your answer there, with report_reply.]\n\n` })
    for (const id of his) {
      const c = news.find(c => c.id === id), called = c ? `Comment ${c.number}` : 'comment'
      all.push({ kind: 'comment', id, marked: `[From Marlotte: ${id === asked ? `what the owner says now is also their ${called} on that Page` : `a message of the owner’s that goes along here is also their ${called} on the Page it is about`}. ${c ? 'Give your answer there, with report_reply.' : 'Marlotte couldn’t look up its number.'}]\n\n` })
    }
    return all
  }
  // Whether First mate goes on from a session. `anew` is one that no message was handed to yet, whether or not its id is
  // known, and it is saved with that id: a session has only what it was handed.
  function resumes(r) { r.anew ||= !r.session; return !!r.session }
  // The book as it is for the session going on now: a new one has none of the comments that the one before it read.
  // Settled as its first message goes, when all that was said is here to tell them from the owner's messages and commands.
  function settled(r) {
    if (r.anew) {
      const said = r.thread.flatMap(i => i.kind === 'run' ? runIds(i) : [i.id])
      r.book.before(r.book.along().filter(id => !said.includes(id)))
    }
    return r.book
  }
  // Those that the session going on now has.
  const read = r => r.session && !r.anew ? r.book.along().filter(id => !waits(r.book, id)) : []
  return { look, goes, asks, resumes, settled, read }
}

module.exports = { commentsOf, openOf }
