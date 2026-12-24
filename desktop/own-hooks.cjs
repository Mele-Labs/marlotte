'use strict'
// What the owner's own hooks made of the calls of a session (own-session.cjs). A hook can rewrite a call that nobody is
// asked about, and only Claude Code's record says so. What was asked shows the request, which is what ran.
const { isDeepStrictEqual } = require('node:util')
const { rewrite, rewritten, end } = require('./own-transcript.cjs')

// `config` says where Claude Code's own folder is. The others are the session's: `touch` shows a changed item, `save`
// keeps the session, and `bounded` cuts what is too long.
module.exports = ({ config, touch, save, bounded }) => ({
  // The record told again: `tools` are the calls so far, by their id.
  told(row, tools) {
    const made = rewrite(row), i = made && tools.get(made.use)
    // One that came after its end made nothing of it.
    if (i && i.output === undefined) i.input = bounded(made.input)
  },
  // What was recorded before Claude Code starts was read when the conversation was, so it isn't read again.
  starts(r) {
    if (!r.hooks || r.hooks.session !== r.session) r.hooks = { session: r.session, to: r.session ? end(config(), r.session) : 0, known: new WeakSet(r.thread.filter(i => i.kind === 'tool')) }
  },
  // It says which session it is. A new one is read from its start.
  is(r) { if (r.hooks.session !== r.session) Object.assign(r.hooks, { session: r.session, to: 0 }) },
  // A turn has ended: what was recorded since the last look.
  ended(r) {
    if (!r.thread.some(i => i.kind === 'tool' && !i.ask && !i.parent && !r.hooks.known.has(i))) return
    let read
    try { read = rewritten(config(), r.session, r.hooks.to) } catch (error) { return console.error('What hooks did not read:', error.message) }
    r.hooks.to = read.to
    for (const i of r.thread) if (i.kind === 'tool') r.hooks.known.add(i)
    for (const [use, input] of read.made) {
      const i = r.thread.findLast(i => i.kind === 'tool' && i.use === use), ran = r.ran.find(t => t.use === use)
      if (!i || i.ask || i.parent || isDeepStrictEqual(i.input, bounded(input))) continue
      i.input = bounded(input)
      touch(r, i)
      if (ran) { ran.input = bounded(input, 300); save(r) }
    }
  },
})
