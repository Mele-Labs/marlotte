'use strict'
// What Claude Code asks, as a card any agent can put up, and the person's answer as Claude Code reads it.
const ALWAYS = 'always'

// What "Always allow" would save, in Claude Code's own terms: its rule when it offers one, or else the
// mode it suggests for the rest of the session.
function always(suggestions) {
  const all = Array.isArray(suggestions) ? suggestions : []
  const rules = all.filter(s => s?.type === 'addRules')
  if (rules.length) return { updates: all.filter(s => s?.type !== 'setMode'),
    words: 'Always allow ' + rules.flatMap(s => s.rules ?? []).map(r => r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName).join(', ') }
  const mode = all.find(s => s?.type === 'setMode')
  if (mode) return { updates: [mode], words: mode.mode === 'acceptEdits' ? 'Allow all edits this session' : 'Allow for this session' }
  if (all.length) return { updates: all, words: 'Always allow' }
}
const CARDS = {
  run: a => ({ kind: 'command', command: a.command }), edit: () => ({ kind: 'edit' }), plan: a => ({ kind: 'plan', text: a.text }),
  server: a => ({ kind: 'server', server: a.server }),
  question: (_, input) => ({ kind: 'question', questions: (input.questions ?? []).map(q => ({ question: q.question, ...(q.header ? { header: q.header } : {}), ...(q.multiSelect ? { several: true } : {}), options: (q.options ?? []).map(({ label, description }) => ({ label, description })) })) }),
}
function ask(request, action) {
  const more = always(request.permission_suggestions), why = request.title ?? request.decision_reason, input = request.input ?? {}
  const card = { ...(CARDS[action.kind] ?? (() => ({ kind: 'other', name: request.tool_name })))(action, input), use: action.use,
    ...(why ? { why: String(why).slice(0, 600) } : {}), ...(request.blocked_path ? { path: request.blocked_path } : {}), always: more ? [{ value: ALWAYS, words: more.words }] : [] }
  function answer(how, { answers, said }) {
    if (how === 'deny') return { behavior: 'deny', message: said?.trim() || 'The owner said no to this.' }
    if (action.kind === 'question' && !(answers && typeof answers === 'object' && Object.values(answers).every(v => typeof v === 'string'))) throw Error('Unavailable')
    return { behavior: 'allow', updatedInput: { ...input, ...(action.kind === 'question' ? { answers } : {}) }, ...(how === ALWAYS ? { updatedPermissions: more.updates } : {}) }
  }
  return { card, answer }
}

module.exports = { ask }
