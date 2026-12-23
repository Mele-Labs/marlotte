// A choice changed after its plan was approved. The approved plan, accepted steps and other work stay as they are.
// Only the steps the choice reaches go on hold, and a new plan waits for the owner's answer. Planned; none of it exists today.

// `was` is every answer the approved plan was made from, `base` where that plan stood, and `next` the new plan's number.
// While a choice is being changed, S.editing holds the answers to go back to if it isn't saved.
const reaches = () => S.later ? goals[S.ship][S.later].reach : inGarden() ? { who: ['send'], how: ['send'], classes: ['send'] } : { who: ['setting'], how: ['send'], classes: ['send'] }
const running = ['approved', 'work', 'quiet', 'fixing', 'paused', 'rule', 'decision', 'step', 'two', 'stepnext', 'stepfailed', 'reassigned', 'sentback', 'accepted']
const waitingOn = () => !!S.change && !S.change.approved && !S.change.dropped
const copy = x => JSON.parse(JSON.stringify(x))
// The words of the plan as it was approved.
const under = (answers, draws) => { const mine = Q; Q = answers; try { return draws() } finally { Q = mine } }
const before = p => S.change && !p.says && S.plan !== S.change.next
const keptWords = p => p.says || (before(p) ? under(S.change.was, () => carried(p)) : carried(p))
const stage = () => S.change && ['replan', 'newplan'].includes(S.status) ? S.change.base.status : S.status
const stands = () => { const [path, query] = (S.onNow || 'overview/work').split('?'), q = new URLSearchParams(query); return { status: path.split('/')[1], on: q.get('on') || '', plan: +q.get('plan') || 2, from: q.get('from') || '' } }
const at = b => b.status + '?' + new URLSearchParams(Object.entries({ on: b.on, plan: b.plan, from: b.from }).filter(x => x[1]))
// The plan's own rows at a given place, with nothing put on hold yet.
function rowsAt(b) {
  const now = [S.status, S.on, S.plan, S.from]
  Object.assign(S, { status: b.status, on: b.on, plan: b.plan, from: b.from })
  try { return planRows(true) } finally { [S.status, S.on, S.plan, S.from] = now }
}
const touched = (b, choices) => { const ids = new Set(choices.flatMap(on => reaches()[on] || [])), rows = rowsAt(b).filter(p => ids.has(p.id)); return { hold: rows.filter(p => !p.accepted), redo: rows.filter(p => p.accepted) } }
const redoTitle = { studio: { setting: 'Change the reminder setting', send: 'Change the reminder' }, garden: { send: 'Change the issue' } }
const titles2 = list => and(list.map(p => `“${p.title}”`))
// Worked out from the plan as it stands, so the warning and what then happens can't differ.
function warning(on) {
  const b = S.change && !S.change.approved ? S.change.base : stands()
  if (['none', 'question'].includes(b.status)) return ''
  if (!running.includes(b.status)) return 'First mate makes a new plan for you to approve.'
  const { hold } = touched(b, [on])
  return `First mate makes a new plan for you to approve. ${hold.length ? `${titles2(hold)} ${hold.length > 1 ? 'go' : 'goes'} on hold until you decide.` : 'Nothing goes on hold.'}`
}
const minute = b => ['step', 'stepnext', 'sentback', 'accepted'].includes(b.status) ? later(times[stepOf(b.on)][b.status === 'step' ? 'done' : 'answered'], 3) : later({ approved: '9:44 AM', two: '3:12 PM', rule: '2:24 PM', paused: '2:24 PM', decision: '2:14 PM', stepfailed: '3:10 PM', reassigned: '3:22 PM' }[b.status] || (b.on === 'setting' ? '9:58 AM' : '2:08 PM'), 0)

// Puts the new plan together from the approved one. An accepted step keeps its words, and gets a step of its own when the choice reaches it.
function replan() {
  const c = S.change, b = c.base
  c.on = answers().filter(on => force(on) !== under(c.was, () => force(on)))
  const { hold, redo } = touched(b, c.on), rows = rowsAt(b)
  c.hold = hold.map(p => p.id); c.src = redo[0]?.id || ''
  plans[c.next] = rows.map(p => {
    const { id, title, who, needs } = plans[b.plan].find(x => x.id === p.id), words = under(c.was, () => carried(plans[b.plan].find(x => x.id === p.id)))
    if (c.hold.includes(id)) return { id, title, who, needs, says: carried(plans[b.plan].find(x => x.id === id)), mark: 'Changed', ...(words !== carried(plans[b.plan].find(x => x.id === id)) && { was: words }), held: 'On hold until you decide' }
    return { id, title, who, needs, outcome: words, says: words, same: true, held: p.accepted ? 'Accepted by you' : ['running', 'pending', 'diamond'].includes(p.glyph) ? 'Carries on' : '' }
  })
  if (c.src) {
    const from = plans[c.next].find(p => p.id === c.src), last = S.later ? 'try' : 'test', test = plans[c.next].findIndex(p => p.id === last), done = rows.find(p => p.id === last)?.accepted, own = plans[b.plan].find(p => p.id === c.src)
    step.redo = { id: 'redo', title: S.later ? goals[S.ship][S.later].redo[c.src] : redoTitle[S.ship][c.src], who: from.who, needs: [c.src], outcome: carried(own), says: carried(own), mark: 'New' }
    plans[c.next].splice(done || test < 0 ? plans[c.next].length : test, 0, step.redo)
    if (test >= 0 && !done) { const t = plans[c.next].find(p => p.id === last); t.needs = [...t.needs, 'redo'] }
    ruleSteps.redo = ruleSteps[c.src] || []
    times.redo = done ? { since: '6:02 PM', done: '6:40 PM', answered: '6:44 PM', again: '6:58 PM', reanswered: '7:05 PM' } : { since: '4:12 PM', done: '4:42 PM', answered: '4:45 PM', again: '4:47 PM', reanswered: '4:49 PM' }
  }
  hours[c.next] = hours[b.plan]
}
// Opened straight from its address, a state needs a changed choice to show.
function sampleChange(redo) {
  if (S.change) return
  sampleAnswers()
  if (S.later) {
    const on = quiz.how ? 'how' : path[0], was = copy(Q)
    A.plan2 = { choice: 'accept', words: '', sent: true }
    S.change = { was, base: { status: 'work', on: reaches()[on][0], plan: 2, from: '' }, next: 8 }
    Q[on] = quiz.how ? { ...Q[on], pick: quiz.how.to.options[1].id } : { picks: [quiz[on].options[1].id], words: '', sent: true }
    return
  }
  const on = redo && !inGarden() ? 'who' : 'how'
  S.change = { was: copy(Q), base: { status: redo ? 'stepnext' : 'work', on: 'send', plan: 2, from: '' }, next: 8 }
  Q[on] = { picks: [quiz[on].options[1].id], words: '', sent: true }
}
// While the new plan waits, wherever the work has got to is what it stands on.
planning.sync = q => {
  if (S.editing && S.later && S.screen === 'quiz' && (q.get('on') || path[0]) !== S.editing.on) { Q = S.editing.was; S.editing = undefined }
  if (S.editing && S.screen !== 'quiz') { Q = S.editing.was; S.editing = undefined }
  if (S.change?.dropped && !(S.screen === 'sitting' && q.get('on') === 'renew')) S.change = undefined
  const place = ['home', 'overview'].includes(S.screen), mine = place && ['replan', 'newplan'].includes(S.status)
  if (mine || q.get('on') === 'renew' || q.get('on') === 'redo' || +q.get('plan') === 8) sampleChange(q.get('on') === 'redo')
  if (!S.change) return
  if (+q.get('plan') === S.change.next && place && !mine) S.change.approved = true
  if (waitingOn() && place && !mine && running.includes(S.status)) {
    S.change.base = { status: S.status, on: q.get('on') || S.change.base.on, plan: S.change.base.plan, from: q.get('from') || '' }
    S.status = S.change.ready ? 'newplan' : 'replan'
  }
  if (mine) { S.change.ready = S.status === 'newplan'; S.change.approved = false }
  if (!S.change.approved && !S.change.dropped) replan()
}
planning.act.rechoose = () => {
  sampleAnswers()
  S.editing = { was: copy(Q), warn: warning(S.on), now: S.onNow, home: S.homeTo, on: S.on }
  move('quiz/open?on=' + S.on)
}
planning.saveChange = () => {
  if (S.later) { const { on, why } = S.editing, was = planning.saveLater(); return was && startChange(was, on, why) }
  const { was, now: from, on } = S.editing, same = now(on) === under(was, () => now(on))
  S.editing = undefined; S.onNow = from
  if (same) return move('ship/detail?on=' + on)
  if (!running.concat('replan', 'newplan').includes(stands().status)) return move('quiz/done')
  startChange(was)
}
const startChange = (was, on, why) => {
  S.change ||= { was, base: stands(), next: 8 }
  S.change.ready = false; A.renew = undefined
  // His reason for the earlier answer comes back with it.
  if (S.later) { S.change.why ||= {}; if (!(on in S.change.why)) S.change.why[on] = why }
  // Changing it back leaves the approved plan as it was.
  if (answers().every(x => force(x) === under(S.change.was, () => force(x)))) { const b = S.change.base; oldReasons(); S.change = undefined; return move('overview/' + at(b)) }
  replan(); move('overview/replan')
}
const oldReasons = () => { for (const [id, why] of Object.entries(S.change.why || {})) why === undefined ? delete W[id] : W[id] = why }
const freshWords = () => S.change.on.filter(on => !asked(on)).map(on => `You changed “${quiz[on].title}” to “${said(on).replace(/\.$/, '')}”.`).join(' ')
const changedWords = () => S.change.said?.lead || [...S.change.on.filter(asked).map(sayAgain), freshWords()].filter(Boolean).join(' ')
const goesBack = c => { const back = c.on.filter(asked), rest = c.on.filter(x => !asked(x)); return [rest.length ? `Your choice goes back to “${rest.map(x => under(c.was, () => said(x))).join('” and “')}”.` : '', ...back.map(x => under(c.was, () => ended(x) ? `This no longer applies again: ${textNow(x)}` : `Goes back to: ${textNow(x)}`))].filter(Boolean).join(' ') }
const renewSpec = () => {
  if (S.change.said) return S.change.said.now
  const c = S.change, held = plans[c.next].filter(p => c.hold.includes(p.id)), one = held.length < 2, on = c.hold.length ? `${titles2(held)} ${one ? 'carries' : 'carry'} on` : ''
  return { title: 'Approve the new plan?', since: later(minute(c.base), 4), voyage, plan: c.next, options: [
    { id: 'accept', title: 'Approve new plan', rec: true, text: [c.src && `Adds “${step.redo.title}”.`, on && `${on} with this change.`].filter(Boolean).join(' ') },
    { id: 'drop', title: 'Keep the approved plan', text: `${goesBack(c)}${on ? ` ${on}.` : ''}` },
    { id: 'back', title: 'Ask for changes', text: on ? `${titles2(held)} ${one ? 'stays' : 'stay'} on hold meanwhile.` : 'The approved plan carries on meanwhile.', words: true }],
  done: a => ({ accept: `New plan approved at ${pressedAt('renew')}.${on ? ` ${on}.` : ''}`, drop: `Recorded at ${pressedAt('renew')}. The approved plan stays.` })[a.choice] || `Changes asked for at ${pressedAt('renew')}. First mate has your words.` }
}
const renewed = () => {
  if (S.change.said) return S.change.said.to
  const c = S.change, b = c.base, choice = A.renew?.choice
  if (choice === 'back') return 'overview/replan'
  if (choice === 'drop') return 'overview/' + at(b)
  const held = c.hold.includes(stepOf(b.on)) && ['work', 'quiet', 'fixing', 'step', 'stepfailed', 'reassigned', 'sentback'].includes(b.status)
  return 'overview/' + at({ ...b, plan: c.next, status: held ? 'work' : b.status === 'accepted' ? 'stepnext' : b.status })
}
