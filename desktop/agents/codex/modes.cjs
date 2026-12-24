'use strict'
// What Codex may do without asking. Three of its settings make each of these: what it may touch (launch.cjs), when it
// asks, and who answers. They go with every turn, so a turn never runs under what an earlier one had.

const MODES = [
  { value: 'ask', name: 'Ask first', about: 'Asks before it changes files or runs a command that does more than read', set: { permissions: 'work', approvalPolicy: 'untrusted', approvalsReviewer: 'user' } },
  { value: 'edit', name: 'Edit freely', about: 'Works in its folder without asking, and asks to go beyond it', set: { permissions: 'work', approvalPolicy: 'on-request', approvalsReviewer: 'user' } },
  { value: 'plan', name: 'Plan', about: 'Reads and plans, and changes nothing', set: { permissions: 'read', approvalPolicy: 'on-request', approvalsReviewer: 'user' } },
  { value: 'auto', name: 'Auto', about: 'Works in its folder, and Codex itself judges what goes beyond it', set: { permissions: 'work', approvalPolicy: 'on-request', approvalsReviewer: 'auto_review' } },
]
const shown = MODES.map(({ set, ...m }) => m)
// `names` are what this start calls the two permissions.
function settings({ mode, model, thinking }, names) {
  const { set } = MODES.find(m => m.value === mode)
  return { ...set, permissions: names[set.permissions], collaborationMode: { mode: mode === 'plan' ? 'plan' : 'default', settings: { model, reasoning_effort: thinking ?? null, developer_instructions: null } } }
}

module.exports = { shown, settings }
