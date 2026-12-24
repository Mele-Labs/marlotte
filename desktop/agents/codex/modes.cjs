'use strict'
// What Codex may do without asking. Three of its settings make each of these: what it may touch (launch.cjs), when it
// asks, and who answers. They go with every turn, so a turn never runs under what an earlier one had.
const { READ, WORK, FREE } = require('./launch.cjs')

const MODES = [
  { value: 'ask', name: 'Ask first', about: 'Asks before it changes files or runs a command that does more than read', set: { permissions: WORK, approvalPolicy: 'untrusted', approvalsReviewer: 'user' } },
  { value: 'edit', name: 'Edit freely', about: 'Works in its folder without asking, and asks to go beyond it', set: { permissions: WORK, approvalPolicy: 'on-request', approvalsReviewer: 'user' } },
  { value: 'plan', name: 'Plan', about: 'Reads and plans, and changes nothing', set: { permissions: READ, approvalPolicy: 'on-request', approvalsReviewer: 'user' } },
  { value: 'auto', name: 'Auto', about: 'Works in its folder, and Codex itself judges what goes beyond it', set: { permissions: WORK, approvalPolicy: 'on-request', approvalsReviewer: 'auto_review' } },
  // Not offered until its security review has passed (docs/design/any-agent/README.md, "Least asking").
  { value: 'free', held: true, name: 'Work anywhere', about: 'Does anything on this Mac without asking, but can’t open Marlotte’s own key', set: { permissions: FREE, approvalPolicy: 'never', approvalsReviewer: 'user' } },
]
const shown = MODES.filter(m => !m.held).map(({ set, ...m }) => m)
function settings({ mode, model, thinking }) {
  return { ...MODES.find(m => m.value === mode).set, collaborationMode: { mode: mode === 'plan' ? 'plan' : 'default', settings: { model, reasoning_effort: thinking ?? null, developer_instructions: null } } }
}

module.exports = { shown, settings }
