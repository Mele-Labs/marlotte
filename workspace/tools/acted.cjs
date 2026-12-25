// Development only. A made-up line of a conversation, with what it says was done as an action, as the app gives it.
const { first } = require('../../desktop/agents/index.cjs')
module.exports = i => i.kind === 'tool' && !i.action ? { ...i, action: first.seen(i) } : i
