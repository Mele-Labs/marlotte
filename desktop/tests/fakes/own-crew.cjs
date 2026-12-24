'use strict'
// The Engine and the crew role as own-session.cjs is given them, held in memory, so its own tests need
// no Engine. The real ones run in tests/own-engine.cjs, tests/own-role.cjs and tests/conversation.cjs.
const { randomUUID } = require('node:crypto')
const { parts } = require('../../own-engine.cjs')

module.exports = function crew() {
  const messages = [], keys = new Map(), log = []
  const me = { messages, log, offline: false, deaf: false, lost: false, says: 'held', asked: 0, seats: 0 }
  // Each crew member's conversation is a thread of its own.
  const threadOf = role => role === 'first-mate' ? 'th_1' : 'th_' + role, on = new Map(), where = m => on.get(m.message) ?? 'th_1'
  const post = (from, text, id, thread, first) => {
    const ids = []
    for (const [n, body] of parts(text).entries()) {
      const key = `${id}-${n + 1}`
      if (!keys.has(key)) {
        // Whole seconds, as the Engine has them.
        const m = { message: 'ms_' + randomUUID(), from, body, seq: messages.length + 1, posted_at: new Date().toISOString().replace(/\.\d+/, ''), ...(first ?? ids[0] ? { reply_to: first ?? ids[0] } : {}), states: [{ party: from === 'owner' ? 'role' : 'owner', read_at: null }] }
        messages.push(m)
        keys.set(key, m)
        on.set(m.message, thread)
      }
      ids.push(keys.get(key).message)
    }
    return { state: 'posted', thread, messages: ids, seq: keys.get(`${id}-${ids.length}`).seq }
  }
  const down = () => me.offline ? { state: 'offline' } : undefined
  me.engine = {
    read: async (role, after = 0) => { const all = messages.filter(m => where(m) === threadOf(role)); return down() ?? { state: 'ok', thread: all.length ? threadOf(role) : null, messages: structuredClone(all.filter(m => m.seq > after)) } },
    // `deaf`: kept, and the answer never came.
    tell: async (role, id, text, after) => { const out = down() ?? post('owner', text, id, threadOf(role), after); return me.deaf ? { state: 'unknown' } : out },
    answer: async (claim, thread, id, text) => down() ?? (me.mute ? { state: 'unknown' } : me.lost ? { state: 'ended' } : me.refuses ? { state: 'refused', code: 'refused' } : post('role', text, id, thread)),
    // A step given to someone, under First mate's own claim. The journal it goes in is the test's.
    assign: async (claim, step) => { const no = down(); if (no) return no.state; (me.assigned ??= []).push([claim, step.voyage, step.step, step.role]); me.onAssign?.(step); return 'ok' },
    seen: async (claim, _, through) => { if (me.unseen) return { state: 'unknown' }; const m = messages.find(m => m.message === through); for (const x of messages) if (x.from === 'owner' && x.seq <= m.seq && where(x) === where(m)) x.states[0].read_at = 'now'; return { state: 'ok' } },
  }
  me.roles = {
    stop() {},
    async take(name, { win, held, keep }) {
      if (me.offline) return { refused: 'engine' }
      if (!held || me.lost) {
        if (!win) return { refused: 'declined' }
        me.asked++
        if (me.says === 'no') return { refused: 'declined' }
        keep({ claim: 'cl_' + ++me.seats, request: 'rq_' + me.seats })
        me.lost = false
      }
      return { claim: 'cl_' + me.seats, started: async pid => { log.push('role ' + pid); return pid === null ? 'gone' : me.says }, end: async () => { log.push('end') } }
    },
  }
  return me
}
