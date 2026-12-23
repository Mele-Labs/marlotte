// A clickable design, not app code. It reads nothing and sends nothing.
const names = { 'first-mate': 'First mate', carpenter: 'Carpenter', surveyor: 'Surveyor', bosun: 'Bosun', navigator: 'Navigator', lookout: 'Lookout' }
const e = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// Copied from workspace/design/ui.ts, which has no build this page can load.
const glyphs = {
  settings: '<path d="M2 4h3m3 0h6M2 8h7m3 0h2M2 12h2m3 0h7"/><circle cx="6.5" cy="4" r="1.5"/><circle cx="10.5" cy="8" r="1.5"/><circle cx="5.5" cy="12" r="1.5"/>',
  home: '<path d="M2.5 7.2 8 2.8l5.5 4.4v6.3h-3.7V9.8H6.2v3.7H2.5z"/>',
  search: '<circle cx="7" cy="7" r="4"/><path d="m10 10 3.5 3.5"/>',
  page: '<path d="M4 2.5h8v11H4zM6 5.5h4M6 8h4M6 10.5h2.5"/>',
  conversation: '<path d="M2.5 3.5h11v7.5H8l-3 2.5V11H2.5z"/>',
  overview: '<circle cx="8" cy="8" r="5.5"/><path d="m10.3 5.7-1.4 3.2-3.2 1.4 1.4-3.2z"/>',
  review: '<path d="M2.5 4h7M2.5 8h5M2.5 12h4M9.5 11l1.8 1.8 3-3.3"/>',
  sitting: '<circle cx="8" cy="8" r="5.5"/><path d="M6.3 6.4a1.8 1.8 0 1 1 2.4 1.7c-.5.2-.7.6-.7 1.1M8 11.2h.01"/>',
  voyage: '<path d="M2.5 11.5h11l-1.6 2H4.1z"/><path d="M8 2.5v8M8 3.5l4 6H8"/>',
  sidebar: '<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><path d="M6.5 3v10"/>',
  open: '<path d="M6.5 3.5h6v6M12.5 3.5 4.5 11.5"/>',
  close: '<path d="m4.5 4.5 7 7M11.5 4.5l-7 7"/>',
  diamond: '<path fill-rule="evenodd" d="M8 2 14 8 8 14 2 8zM7.25 4.9h1.5v3.7h-1.5zM7.25 9.7h1.5v1.45h-1.5z" fill="currentColor" stroke="none"/>',
  ring: '<circle cx="8" cy="8" r="5.25"/>',
  running: '<circle cx="8" cy="8" r="5.25" stroke-opacity=".6"/><circle cx="8" cy="8" r="2.75" fill="currentColor" stroke="none"/>',
  done: '<circle cx="8" cy="8" r="5.25"/><path d="m5.75 8.1 1.5 1.5 3-3.2"/>',
  reported: '<circle cx="8" cy="8" r="5.25" stroke-dasharray="2.75 2.75"/><path d="m5.75 8.1 1.5 1.5 3-3.2"/>',
  refused: '<circle cx="8" cy="8" r="5.25"/><path d="m6.1 6.1 3.8 3.8M9.9 6.1l-3.8 3.8"/>',
  decided: '<path d="M4 2.5h8v11l-4-2.8-4 2.8zM6 6.4l1.4 1.4L10 5"/>',
  pending: '<circle cx="8" cy="8" r="5.25" stroke-dasharray="2.75 2.75"/>',
  blocked: '<circle cx="8" cy="8" r="5.25"/><path d="m4.6 11.4 6.8-6.8"/>',
  held: '<circle cx="8" cy="8" r="5.25"/><path d="M6.9 6.1v3.8M9.1 6.1v3.8"/>',
  clock: '<circle cx="8" cy="8" r="5.25"/><path d="M8 5v3.2l2 1.3"/>',
  send: '<path d="M3.5 8h9M9 4.5 12.5 8 9 11.5"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  deck: '<path d="M2.5 5h11M2.5 8h11M2.5 11h11"/>',
}
const icon = n => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[n]}</svg>`
const art = '../../../workspace/design/art/'
const face = role => `<img class="face" data-face alt="" src="${art}${role}.neutral.png">`
const key = k => `<kbd data-keycap aria-hidden="true">${k}</kbd>`
const go = (to, words, cls = '', extra = '') => `<button type="button" class="${cls}" data-go="${to}" ${extra}>${words}</button>`
const act = (name, words, cls = '', extra = '') => `<button type="button" class="${cls}" data-act="${name}" ${extra}>${words}</button>`
const quote = text => `<blockquote>${e(text)}</blockquote>`

// Where the reader is, and what the app knows. Each is a separate fact, so an answer never changes what it answered.
//   #screen/status?on=<plan or result being answered>&plan=<approved revision>&choice=&step=&from=<what this one replaced>
const statuses = {
  home: { start: 'Start', sent: 'Goal sent', question: 'Quiz ready', resumed: 'Quiz half done', clear: 'Clear goal, plan ready', cited: 'Later goal, plan ready', plan: 'Plan ready', work: 'Under way', paused: 'Plan must change', replan: 'Choice changed', newplan: 'Changed, plan ready', rule: 'Rule must change', decision: 'Two questions', step: 'Step done', two: 'Two steps done', stepnext: 'Step accepted', sentback: 'Sent back', accepted: 'Every step accepted', ready: 'Every step done (proposed)', many: 'Many waiting', quiet: 'Nothing needs you', stale: 'Note is old', empty: 'New Ship', notsent: 'Goal not sent', loading: 'Loading', offline: 'Offline', failed: 'Couldn’t load' },
  overview: { none: 'No plan yet', question: 'Quiz ready', plan: 'Plan ready', asked: 'Changes asked for', approved: 'Just approved', work: 'Under way', quiet: 'No recent update', fixing: 'Rule broken, being fixed', paused: 'Plan must change', replan: 'Choice changed', newplan: 'Changed, plan ready', rule: 'Rule must change', decision: 'Two questions', step: 'Step done', two: 'Two steps done', stepnext: 'Step accepted', stepfailed: 'Step failed', reassigned: 'Failed, assigned again', sentback: 'Sent back', accepted: 'Every step accepted', ready: 'Every step done (proposed)', stale: 'Note is old', loading: 'Loading', offline: 'Offline', failed: 'Couldn’t load' },
  sitting: { open: 'Open', recording: 'Recording', held: 'Answered offline', unknown: 'Outcome unknown', nosave: 'Couldn’t save', resend: 'Couldn’t save, will retry', refused: 'Engine refused it', restart: 'Closed before it finished', newer: 'Changed while reading', earlier: 'Earlier answer recorded', recorded: 'Recorded', offline: 'Offline', none: 'Nothing waiting', loading: 'Loading', failed: 'Couldn’t load' },
}
Object.assign(statuses, planning.statuses)
statuses.review = { ...statuses.sitting, none: 'No result yet' }
const titles = { home: 'Home', overview: 'Voyage', sitting: 'Sitting', review: 'Review', ...planning.titles }
// Which review is approved, which waits on data, and which is only a proposal. The strip names the group.
const groups = {
  'Approved, build this': { setting: 'Step 1', send: 'Step 2', skip: 'Step 3', test: 'Step 4, the last', failing: 'A check failed', send2: 'Two waiting, step 2', skip2: 'Two waiting, step 3', returned: 'After sending back', redo: 'Changed choice', long: 'Long plan', nopictures: 'No pictures' },
  'Planned, needs data': { preview: 'With a preview', nopreview: 'Preview missing', allows: 'Risk and undo', unchecked: 'A rule not checked' },
  'Proposed, not approved': { whole: 'Whole Voyage' },
}
const groupOf = on => Object.keys(groups).find(g => groups[g][on])
const subjects = {
  sitting: { columns: 'Other Voyage', who: 'Before planning, today', plan1: 'First plan', plan2: 'Changed plan', clear: 'Clear goal', cited: 'Follows a decision', change: 'Plan must change', renew: 'Choice changed', rule: 'Rule must change', teacher: 'One of two', late: 'Two of two' },
  review: Object.assign({}, ...Object.values(groups)),
  ...planning.subjects,
}
// Two decisions wait at once while the crew works, so the Sitting lists them.
const pair = ['teacher', 'late']
const stillOpen = () => pair.filter(on => !A[on]?.sent)
const locks = ['recording', 'held', 'unknown', 'resend', 'earlier', 'recorded'], retries = ['nosave', 'refused', 'restart']
const settled = ['recorded', 'earlier']
const S = { ship: 'studio', crew: 'planned', theme: 'midnight', scale: '1', bar: '1', pics: 'now' }
// What the owner chose and wrote, kept under the exact plan or result it was about. Nothing else reads it.
let A = {}

const params = ['on', 'plan', 'choice', 'step', 'from', 'ship', 'later', 'crew', 'theme', 'scale', 'bar']
function read() {
  const [path, query = ''] = location.hash.slice(1).split('?')
  const [screen, status] = path.split('/')
  S.screen = statuses[screen] ? screen : 'home'
  S.status = statuses[S.screen][status] ? status : Object.keys(statuses[S.screen])[0]
  const q = new URLSearchParams(query)
  S.ship = q.get('ship') === 'garden' ? 'garden' : 'studio'; S.later = Object.keys(laterGoals).includes(q.get('later')) && (q.get('crew') || S.crew) === 'planned' ? q.get('later') : ''; board(S.ship, S.later)
  for (const k of ['crew', 'theme', 'scale', 'bar']) if (q.get(k)) S[k] = q.get(k)
  if (S.later && !laterStates[S.screen]) S.screen = 'overview'
  if (straight() && !drawnStates()[S.screen].includes(S.status)) S.status = ['home', 'overview'].includes(S.screen) ? 'work' : drawnStates()[S.screen][0]
  if (!rules() && ['home', 'overview'].includes(S.screen) && ['fixing', 'rule'].includes(S.status)) S.status = 'work'
  planning.sync(q)
  if (planning.statuses[S.screen]) return planning.read(q)
  const asked = q.get('on') || '', result = { step: 'send', two: 'send2', stepnext: 'send', sentback: 'send', accepted: 'test', ready: 'whole', many: 'send', offline: 'send', paused: 'change', rule: 'rule', fixing: 'send', clear: 'clear', cited: 'cited' }[S.status]
  S.on = subjects[S.screen] ? (subjects[S.screen][asked] ? asked : S.screen === 'review' ? 'send' : 'plan1') : result && !subjects.review[asked] ? result : asked
  if (S.status === 'two' && !twin[S.on]) S.on = 'send2'
  // A plan that work has started on was approved.
  if (S.later && ['approved', 'work', 'replan', 'newplan'].includes(S.status) && ['home', 'overview'].includes(S.screen) && !planNow()) A.plan2 = { choice: 'accept', words: '', sent: true }
  if (S.later) S.on = S.screen === 'sitting' ? (asked === 'renew' || (asked === 'others' && othersOpen()) ? asked : 'plan2') : S.status === 'work' ? (steps2().includes(asked) ? asked : 'setting') : S.status === 'approved' ? 'setting' : S.status === 'asked' ? 'plan2' : ''
  else if (inGarden()) S.on = S.screen === 'sitting' ? (['rule', 'who', 'renew'].includes(S.on) ? S.on : 'plan2') : S.status === 'rule' ? 'rule' : subjects.review[S.on] && !gardenResults[S.on] ? 'send' : S.on
  S.from = S.on === 'returned' ? (['setting', 'send', 'skip', 'test', 'failing', 'send2', 'skip2', 'unchecked', 'redo'].includes(q.get('from')) ? q.get('from') : 'send') : ''
  if (twin[S.from] && !A[twin[S.from]]?.sent) S.from = stepOf(S.from)
  S.plan = S.status === 'paused' ? 2 : { plan1: 1, plan2: 2, long: 3, clear: 5, cited: 6, change: q.get('plan') === '7' ? 7 : 4 }[S.on] || +q.get('plan') || 2
  if (S.change && (S.on === 'renew' || +q.get('plan') === S.change.next)) S.plan = S.change.next
  else if (straight()) S.plan = 2
  else if (!plans[S.plan] || (S.plan === 3 && (S.screen === 'sitting' || ['plan', 'asked', 'question', 'none', 'decision'].includes(S.status))) || ([5, 6].includes(S.plan) && !['clear', 'cited'].includes(S.on)) || ([1, 7].includes(S.plan) && subjects.review[S.on] && !steps().some(p => p.id === stepOf(S.on)))) S.plan = 2
  if (['replan', 'newplan'].includes(S.status)) { const b = S.change.base; S.on = b.on; S.plan = b.plan; S.from = b.from }
  if (S.on === 'redo' && !S.change?.src) S.on = 'send'
  // A state opened straight from its address needs an answer to show.
  if (S.on === 'returned') {
    if (A[S.from]?.choice !== 'back' || !A[S.from].sent) A[S.from] = { choice: 'back', words: sampleWords(S.from), sent: true }
    if (A.returned?.from !== S.from) A.returned = { from: S.from }
  }
  const lands = { sentback: 'back', stepnext: 'accept', accepted: 'accept', earlier: 'back' }[S.status]
  if (S.on && (lands || locks.includes(S.status) || retries.includes(S.status) || S.status === 'newer') && !A[S.on]?.choice && !A[S.on]?.words) {
    const question = subjects.sitting[S.on] && !S.on.startsWith('plan'), choice = q.get('choice') || lands || (question ? spec(S.on).options[0].id : 'accept')
    A[S.on] = { ...A[S.on], choice, step: S.on === 'whole' && choice === 'back' ? q.get('step') || 'send' : '', words: choice === 'back' ? sampleWords(S.on) : subjects.review[S.on] ? (today() ? written[keyOf(S.on)].accept : '') : S.status === 'newer' ? 'Could it say who’s teaching, too?' : '', sent: S.screen !== 'review' && S.screen !== 'sitting' }
  }
}
const steps = () => plans[S.plan]
const steps2 = () => plans[2].map(p => p.id)
// A step's work can be asked about in more than one drawn case. These say which step a case is about.
const twin = { send2: 'skip2', skip2: 'send2' }
const base = on => on === 'returned' ? S.from : on
const keyOf = on => S.later && on !== 'redo' && step[on] ? on : ({ setting: 'setting', skip: 'skip', skip2: 'skip', test: 'test', failing: 'failing', whole: 'whole', redo: S.change?.src })[base(on)] || 'send'
const stepOf = on => base(on) === 'redo' ? 'redo' : ({ failing: 'skip', whole: A.whole?.step || '' })[keyOf(on)] ?? keyOf(on)
const mate = () => twin[base(S.on)]
const yes = on => !!A[on]?.sent && (A[on].choice === 'accept' || A[on].fixed)
// The steps the owner has accepted, leaving out the one being answered or counting it.
function accepted(now) {
  if (S.on === 'whole') return []
  const ids = steps().map(p => p.id), cur = stepOf(S.on), other = mate()
  const before = other ? ['setting', ...(yes(other) ? [stepOf(other)] : [])] : ids.slice(0, ids.indexOf(cur))
  return now ? [...before, cur] : before
}
const names2 = list => list.map(p => `“${p.title}”`).join(' and ')
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const stepsLeft = () => steps().length - accepted(true).length
const isNot = () => say.last || `It isn’t in ${ship} yet.`
// Read from the plan and the acceptances, so it is right for any plan.
function acceptLine() {
  if (S.on === 'whole') return `Counts every step as done. ${isNot()}`
  const other = mate(), open = other && !A[other]?.sent ? stepOf(other) : '', done = accepted(true)
  const rest = steps().filter(p => !done.includes(p.id) && p.id !== open)
  const again = rest.length > 2 ? ` You’ll be asked again after each of the other ${rest.length} steps.` : rest.length ? ` You’ll be asked again after ${names2(rest)}.` : ''
  return `Counts this step as done.${open ? ` “${step[open].title}” is waiting for you too.` : ''}${again}${stepsLeft() ? '' : ' ' + isNot()}`
}
// Named only when this step is the one thing holding another back.
function ifYouWait() {
  const cur = stepOf(S.on), done = accepted()
  const stuck = S.on === 'whole' ? [] : steps().filter(p => p.needs.includes(cur) && p.needs.every(id => id === cur || done.includes(id)))
  return !stuck.length ? '' : stuck.length > 2 ? `${stuck.length} steps can’t start.` : `${names2(stuck)} can’t start.`
}
const later = (t, min) => { const [, h, m, half] = t.match(/(\d+):(\d+) (.)/), all = (h % 12 + (half === 'P' ? 12 : 0)) * 60 + +m + min; return `${(Math.floor(all / 60) + 11) % 12 + 1}:${String(all % 60).padStart(2, '0')} ${all >= 720 ? 'PM' : 'AM'}` }
const second = on => on === 'returned' || A[on]?.again
const finished = on => on === 'whole' ? times.test.done : on === 'skip2' ? '3:09 PM' : times[stepOf(on)][second(on) ? 'again' : 'done']
const answered = (on = S.on) => A[on]?.at || (on === 'whole' ? times.test.answered : twin[on] ? (A[twin[on]]?.sent ? '3:14 PM' : '3:12 PM') : times[stepOf(on)][second(on) ? 'reanswered' : 'answered'])
const sampleWords = on => on === 'plan1' ? 'Send it at 6 PM, and don’t remind anyone about a cancelled class.' : on === 'plan2' ? say.words || 'Could it say who’s teaching, too?' : { renew: 'Keep it short.', clear: 'Say it in Spanish, too.', cited: 'Tell the front desk, too.', change: 'Ask the teachers to mark them for now.' }[on] || written[keyOf(on)].back
function url(to) {
  const [path, query = ''] = to.split('?')
  const own = Object.fromEntries(new URLSearchParams(query))
  const all = { ...(path.startsWith('home') ? {} : { plan: S.plan }), ...own, ...(inGarden() ? { ship: 'garden' } : {}), ...(S.later ? { later: S.later } : {}), crew: S.crew, theme: S.theme, ...(S.scale === '1' ? {} : { scale: S.scale }), ...(S.bar === '1' ? {} : { bar: S.bar }) }
  return '#' + path + '?' + new URLSearchParams(params.filter(k => all[k]).map(k => [k, all[k]]))
}
const here = (status = S.status) => `${S.screen}/${status}?${new URLSearchParams(Object.entries({ on: S.on, plan: S.plan, choice: A[S.on]?.choice, step: A[S.on]?.step, from: S.from }).filter(x => x[1]))}`
function move(to, focus = 'h1') {
  S.focus = focus; S.rail = false; S.note = ''; S.landed = ''
  const next = url(to)
  if (location.hash !== next) history.pushState(null, '', next)
  read(); draw()
}
const today = () => S.crew === 'today'
// Today no check has a plain sentence and no result has a recommendation, so neither is shown.
const failWords = () => today() ? '1 check failed' : `1 check failed: ${failing.text}`
const withFail = bad => bad ? `, with ${failWords()}${today() ? '.' : ''}` : missed().length ? `, with ${looseWords}.` : '.'
// Accepting needs no words, so an unchecked rule is named beside the button and on the receipt, as a failed check is.
const looseWords = '1 rule not checked'
const tell = () => today() ? ' Marlotte can’t message First mate yet, so tell First mate yourself.' : ''

// Shared pieces

const lost = () => `<p class="notice" role="status"><strong>Connection lost.</strong> Showing the journal as of ${later(pressedAt(), -1)}.</p>`
const failed = `<div class="blank" role="alert"><p><strong>Couldn’t read the latest records.</strong> Nothing was changed.</p>${act('retry', 'Try again', 'outline')}</div>`
const loading = `<div class="skeleton" aria-busy="true"><p role="status">Loading…</p><i></i><i></i><i></i></div>`
const isOffline = () => S.status === 'offline' || S.status === 'held'
// First mate's own sentence is a record default builds don't serve, so today it is left out.
const byline = (text, at, link = '') => today() || !text ? '' : `<div class="byline">${face('first-mate')}<p>${text}</p><small>First mate · ${at}${link ? ` · ${link}` : ''}</small></div>${S.status === 'stale' ? `<p class="old">${icon('clock')}First mate wrote this before the latest change. Everything below is live.</p>` : ''}`
const chip = n => `<span data-count>${n}</span>`

// What waits on the owner, oldest first

function waiting() {
  const plan = (r, on = 'plan' + r) => ({ title: spec(on).title, from: spec(on).voyage, since: spec(on).since, rec: on === 'change' ? 'approving the new plan' : 'approving', go: `sitting/open?on=${on}` })
  const one = on => ({ title: spec(on).title, from: voyage, since: spec(on).since, rec: spec(on).options[0].rec ? 'accepting' : '', fail: spec(on).bad, loose: on === 'unchecked' && missed().length, go: `review/open?on=${on}&plan=${S.plan}${S.from ? '&from=' + S.from : ''}` })
  const half = S.status === 'resumed' ? 2 : path.filter(isAnswered).length % path.length, who = !today() ? { title: 'A few questions before I plan this', from: voyage, since: '9:06 AM', note: half ? `${half} of ${path.length} answered` : `${path.length} questions`, button: half ? 'Continue' : 'Open', go: `quiz/open?on=${path[half] || path[0]}` } : { title: spec('who').title, from: voyage, since: '9:06 AM', asked: true, rec: quiz.who.options[0].title.toLowerCase(), go: 'sitting/open?on=who' }
  const asks = stillOpen().map(on => ({ title: spec(on).title, from: voyage, since: spec(on).since, asked: true, rec: on === 'late' ? 'sending it right away' : 'naming the teacher', go: `sitting/open?on=${on}&plan=${S.plan}` }))
  if (['replan', 'newplan'].includes(S.status)) {
    // What already waited still does, unless its step is on hold.
    const place = S.status, c = S.change
    S.status = c.base.status
    const rest = waiting().filter(n => !c.hold.some(id => (n.go.match(/^review\/\w+\?on=(\w+)/) || [])[1] && stepOf(n.go.match(/on=(\w+)/)[1]) === id))
    S.status = place
    return place === 'newplan' && !A.renew?.sent ? [...rest, { title: spec('renew').title, from: voyage, since: spec('renew').since, rec: 'approving', go: 'sitting/open?on=renew' }] : rest
  }
  const mine = ['question', 'resumed'].includes(S.status) ? [who] : S.status === 'clear' || S.status === 'cited' ? (A[S.on]?.sent ? [] : [plan(S.plan, S.on)]) : S.status === 'rule' ? (A.rule?.sent ? [] : [{ title: story.ask, from: voyage, since: '2:22 PM', rec: `allowing it for this ${story.only} only`, go: 'sitting/open?on=rule&plan=2' }]) : S.status === 'paused' ? (today() || A.change?.sent ? [] : [plan(4, 'change')]) : S.status === 'plan' ? [plan(S.plan)] : S.status === 'decision' ? asks
    : S.status === 'two' ? ['send2', 'skip2'].filter(on => !A[on]?.sent).map(one) : ['step', 'ready', 'many', 'offline'].includes(S.status) && !S.later ? [one(S.on)] : []
  if (S.screen !== 'home') return mine
  const elsewhere = (title, from, since, rec) => ({ title, from, since, asked: true, rec, go: 'out:Sitting' })
  const old = S.later ? othersWaiting() : straight() || ['quiet', 'empty', 'loading', 'failed'].includes(S.status) || A.columns?.sent ? [] : [{ title: spec('columns').title, from: other, since: 'yesterday, 4:10 PM', asked: true, rec: 'name and email', go: 'sitting/open?on=columns' }]
  const more = S.status === 'many' ? [elsewhere('Which day does the week start?', 'Weekly calendar', '9:50 AM', 'Monday'), elsewhere('Who can cancel a class?', 'Cancel from a phone', '10:15 AM', ''), elsewhere('Keep last year’s classes?', 'Weekly calendar', '11:02 AM', 'keeping them'), elsewhere('Refund in full or in credit?', 'Cancel from a phone', '1:40 PM', '')] : []
  return [...old, ...more, ...mine]
}
function needsYou(list) {
  const all = S.showAll || list.length <= 5, shown = all ? list : list.slice(0, 4), home = S.screen === 'home'
  // Today a decision records when it was asked and a result records neither that nor a recommendation.
  const about = n => [home && n.from, today() ? n.asked && 'asked ' + n.since : 'waiting since ' + n.since, n.fail && '<strong>1 check failed</strong>', n.loose && `<strong>${looseWords}</strong>`, n.note || (n.rec ? 'First mate recommends ' + n.rec : !today() && 'No recommendation from First mate')].filter(Boolean).join(' · ').replace(/^[a-z]/, c => c.toUpperCase())
  const row = (n, i) => `<li><span data-diamond>${icon('diamond')}</span><div><p id="need-${i}">${n.title}</p>${about(n) ? `<small>${about(n)}</small>` : ''}</div>${go(n.go, n.button || 'Open', i ? 'outline' : 'primary', `aria-describedby="need-${i}"`)}</li>`
  return `<section class="needs-you" aria-labelledby="needs"><h2 id="needs">Needs you${list.length ? ' ' + chip(list.length) : ''}${home || !list.length ? '' : key('⌘⇧D')}</h2>${list.length
    ? `<ul class="needs">${shown.map(row).join('')}</ul>${all ? '' : act('all', `Show all ${list.length}`, 'quiet more')}`
    : `<p class="nothing" id="calm" tabindex="-1">${home ? 'Nothing needs you. The crew will ask here when something does.' : 'Nothing needs you in this Voyage.'}</p>`}</section>`
}

// The plan as the records have it: a step's status and its assignment, and no guess at who is working

function planRows(raw) {
  const s = stage(), list = steps(), cur = stepOf(S.on), other = mate(), number = id => list.findIndex(p => p.id === id) + 1
  const mine = s === 'two' ? ['send2', 'skip2'] : [S.on, ...(other ? [other] : [])]
  const done = s === 'two' ? ['setting', ...mine.filter(yes).map(stepOf)] : accepted(['stepnext', 'accepted'].includes(s))
  const rows = list.map(p => {
    const row = (glyph, words, more = {}) => ({ ...p, n: number(p.id), glyph, words, held: true, ...more })
    const sentBack = on => row('ring', `Sent back · ${answered(on)}`, { kind: 'Sent back', when: 'sent back ' + answered(on), note: quote(A[on]?.words || ''), under: 'No reply yet.' })
    if (['plan', 'none'].includes(s)) return row('', '', { held: false })
    if (['approved', 'asked'].includes(s)) return row('ring', 'Not started', { held: false, next: true })
    if (S.on === 'whole') return s === 'sentback' && p.id === cur ? sentBack('whole') : row('reported', 'Reported done', { tone: 'success' })
    if (done.includes(p.id)) return row('done', p.id === 'send' && gap().length ? `Accepted by you, with ${looseWords}` : 'Accepted by you', { tone: 'success', accepted: true, loose: p.id === 'send' && !!gap().length, note: p.id === 'skip' && yes('failing') ? `<p>${failWords()}</p>` : '' })
    const on = mine.find(x => stepOf(x) === p.id), isBack = on && A[on]?.sent && A[on].choice === 'back'
    if (on && ((s === 'two' && isBack) || (s === 'sentback' && (on === S.on || isBack)))) return sentBack(on)
    if (on && ['step', 'two', 'many', 'offline'].includes(s)) return row('diamond', 'Needs you', { tone: 'attention' })
    if (p.id === cur) {
      if (s === 'stepfailed') return row('refused', 'Failed · 3:05 PM', { tone: 'failure', note: '<p>The reminder arrived twice in testing.</p>', under: 'Nobody is assigned to this yet.', held: false })
      if (s === 'reassigned') return row('pending', 'Assigned · since 3:20 PM', { who: 'bosun', note: '<p>Failed at 3:05 PM: the reminder arrived twice in testing.</p>' })
      const since = times[p.id].since
      if (s === 'rule' && !A.rule?.sent) return row('held', 'On hold · 2:20 PM', { note: `<p>${story.why}</p>`, under: 'The work so far is kept.' })
      if (s === 'fixing') return row('running', `In progress · since ${since}`, { kind: 'In progress', when: 'since ' + since, tone: 'ink', under: `Sent back to ${names[p.who]} at 2:05 PM. ${story.broke}` })
      return row('running', `In progress · since ${since}`, { kind: 'In progress', when: 'since ' + since, tone: 'ink', under: today() || p.id !== 'send' ? '' : s === 'quiet' ? 'No update since 2:05 PM.' : say.update || 'Sent the first reminder to a test student. 2:05 PM' })
    }
    if (s === 'paused' && p.id === 'skip' && !today()) return row('held', 'On hold · 2:20 PM', { note: '<p>The calendar doesn’t record cancelled classes.</p>', under: 'The work so far is kept.' })
    const waits = p.needs.filter(id => !done.includes(id)).map(number)
    if (waits.length) return row('blocked', waits.length > 2 ? `Waiting on ${waits.length} steps` : `Waiting on step${waits.length > 1 ? 's' : ''} ${waits.join(' and ')}`, { held: false, next: !['paused', 'rule'].includes(s) })
    if (p.id === 'skip' && !(s === 'stepnext' && cur === 'setting')) return row('pending', 'Assigned · since 1:12 PM', { kind: 'Assigned', when: 'assigned 1:12 PM' })
    return row('ring', 'Not started', { held: false, next: true })
  })
  if (raw || !['replan', 'newplan'].includes(S.status)) return rows
  return rows.map(p => !S.change.hold.includes(p.id) ? p : { ...p, glyph: 'held', words: `On hold · ${minute(S.change.base)}`, tone: '', kind: '', when: '', next: false, note: `<p>You changed a ${S.later ? 'decision' : 'choice'} this step uses.</p>`, under: ['running', 'diamond', 'pending'].includes(p.glyph) ? 'The work so far is kept.' : '' })
}
// First mate's line about the step being answered, shared by Home and the Voyage.
function stepNote() {
  const name = S.on === 'whole' ? '' : `“${step[stepOf(S.on)]?.title}”`, done = S.on && subjects.review[S.on] ? later(finished(S.on), 1) : ''
  return { step: [S.on === 'failing' ? `${name} is done, but one check failed.` : missed().length ? `${name} is done, but one rule wasn’t checked.` : S.on === 'returned' ? `${name} is ready again with your change.` : `${name} is ready for you.`, done],
    two: [stillTwo() === 2 ? 'Two steps are ready for you.' : 'One step still needs you.', '3:10 PM'], stepnext: ['On track.', done && later(answered(), 2)], sentback: [S.on === 'whole' ? 'You sent one step back.' : `You sent ${name} back.`, done && later(answered(), 2)],
    ready: ['Every step is reported done.', done], accepted: [S.on === 'whole' ? '' : 'Every step is accepted.', done && later(answered(), 2)] }[{ many: 'step', offline: 'step' }[S.status] || S.status]
}
const changeNote = () => ({ replan: ['I’m making a new plan from your change.', S.change && later(minute(S.change.base), 1)], newplan: ['The new plan is ready for you.', S.change && later(minute(S.change.base), 4)] })[S.status]
const stillTwo = () => ['send2', 'skip2'].filter(on => !A[on]?.sent).length
const roleLink = r => today() ? names[r] : go('out:Conversation', names[r], 'link', `aria-label="${names[r]}, conversation"`)
const phase = (glyph, words, tone = '') => `<span class="phase" data-tone="${tone}">${glyph ? icon(glyph) : ''}<span>${words}</span></span>`

// Home

function home() {
  const s = S.status, off = s === 'offline'
  if (s === 'loading' || s === 'failed') return `<h1 tabindex="-1">${ship}</h1>` + (s === 'loading' ? loading : failed)
  if (s === 'empty') return `<div class="fresh"><img alt="" src="${art}first-mate.neutral.png"><h1 tabindex="-1">${ship}</h1>${today() ? noMessages : composer(3)}</div>`
  const said = {
    question: ['I have a few questions before I plan this.', '9:06 AM'], resumed: ['Two answers saved, one to go.', '9:09 AM'], clear: ['That goal was clear, so I went straight to a plan.', '9:15 AM'], cited: ['The next plan is ready. It keeps your quiet hours.', '10:05 AM'], paused: ['One step is on hold. The plan needs your say before it goes on.', '2:22 PM'], rule: ['One step is on hold. Keeping a rule would cost part of the goal.', '2:22 PM'], plan: [say.ready || 'The reminder plan is ready for you.', S.plan === 1 ? '9:12 AM' : '9:31 AM'],
    work: S.on === 'setting' ? [say.first || 'The reminder setting is under way.', '9:55 AM'] : [say.work || 'Students can already choose reminders. Sending them is under way.', '2:05 PM'], quiet: ['Students can already choose reminders. Sending them is under way.', '2:05 PM'],
    decision: ['On track. The reminder needs two answers from you.', '2:12 PM'], stale: ['The reminder plan is ready for you.', '9:31 AM'],
  }[s] || changeNote() || stepNote()
  const [text, at] = said || [say.start || 'The class list is waiting on one answer from you.', 'yesterday, 4:12 PM']
  const link = away[s] ? go('out:Overview', away[s], 'link') : said ? go(`overview/${{ many: 'step', stale: 'work', resumed: 'question' }[s] || s}?on=${S.on}&plan=${S.plan}${S.from ? '&from=' + S.from : ''}`, voyage, 'link') : go('out:Overview', other, 'link')
  const top = today() ? `<h1 tabindex="-1">${ship}</h1>` : `<p class="eyebrow">What we’re building</p><h1 tabindex="-1">${mission.title}</h1><p class="line">${mission.line}</p>${byline(text, at, link)}`
  const list = othersHeld() ? [] : [['navigator', 'running', 'In progress', say.read || 'Read the school’s file', other, 'since yesterday, 3:20 PM']]
  const rows = said && !['question', 'resumed', 'clear', 'cited', 'plan'].includes(s) ? planRows() : [], upNext = rows.find(r => r.next)
  for (const r of rows.filter(r => r.when)) list.push([r.who, r.glyph, r.kind, r.title, voyage, r.when])
  const underway = `<section aria-labelledby="underway"><h2 id="underway">Underway ${chip(list.length)}</h2><ul class="underway">${list.map(([who, glyph, word, title, from, when]) => `<li><span class="who">${face(who)}${names[who]}</span><span class="what"><span data-glyph="${glyph}">${icon(glyph)}<span class="visually-hidden">${word}: </span></span>${title}</span><small class="from">${from}</small><small class="since">${when}</small></li>`).join('')}</ul></section>`
  const next = upNext ? `<dl class="facts"><dt>Up next</dt><dd>${upNext.title}</dd></dl>` : ''
  const sent = s === 'sent' && !today() ? `<section class="sent" aria-labelledby="sent-title"><h2 id="sent-title" tabindex="-1">Sent to First mate</h2>${quote(S.goal || goal)}<small>9:04 AM · No reply yet · ${go('out:Conversation', 'Conversation', 'link')}</small></section>` : ''
  return `${off ? lost() : ''}<div class="top">${top}</div>${sent}${needsYou(waiting())}${underway}${next}<div class="dock">${today() ? noMessages : composer(1)}</div>`
}
const noMessages = `<p class="unavailable">You can’t message First mate from here yet. Start First mate from the project folder in Claude Code or Codex.</p>`
function composer(rows) {
  const s = S.status
  if (s === 'notsent') S.goalDraft ||= goal
  const said = s === 'offline' ? '<p class="hint" id="goal-said">You can write now and send when you’re back.</p>' : s === 'notsent' ? '<p class="hint" id="goal-said" data-tone="failure" role="alert"><strong>Not sent.</strong> Your words are still here.</p>' : ''
  return `<form class="ask" aria-label="Ask First mate">${said}<textarea id="goal" rows="${rows}" aria-label="Ask First mate anything" placeholder="Ask First mate anything…" ${said ? 'aria-describedby="goal-said"' : ''}>${e(S.goalDraft || '')}</textarea>${act('goal', icon('send'), 'primary', `aria-label="Send" aria-keyshortcuts="Meta+Enter" ${s === 'offline' ? 'disabled' : ''}`)}</form>`
}

// Voyage overview

function overview() {
  const s = S.status, head = extra => `<div class="top"><p class="eyebrow">Voyage</p><h1 tabindex="-1">${voyage}</h1><p class="line">${s === 'none' ? goal : say.line || 'Students get a reminder the evening before class, so fewer of them miss it.'}</p>${extra}</div>`
  if (s === 'loading') return head('') + loading
  if (s === 'failed') return head('') + failed
  const said = {
    question: ['I have a few questions before I plan this.', '9:06 AM'], paused: ['The rest carries on while you decide.', '2:22 PM'], rule: ['The rest carries on while you decide.', '2:22 PM'], fixing: ['On track.', '2:06 PM'], plan: [S.plan === 1 ? 'Three steps. The reminder goes out at 8 PM.' : say.note || 'The reminder now goes out at 6 PM and skips cancelled classes.', S.plan === 1 ? '9:12 AM' : '9:31 AM'],
    work: ['On track.', S.on === 'setting' ? '9:55 AM' : '2:05 PM'], quiet: ['On track.', '2:05 PM'], stale: ['The plan is ready for you.', '9:31 AM'], decision: ['On track. The reminder needs two answers from you.', '2:12 PM'], stepfailed: ['Sending the reminder failed.', '3:08 PM'], reassigned: ['Bosun has the failed step now.', '3:20 PM'],
  }[s] || changeNote() || stepNote() || []
  const rows = planRows(), yours = rows.filter(r => r.accepted)
  const at = approvedAt()
  const sub = { plan: 'proposed', asked: 'changes asked for', approved: `approved ${at}` }[stage()] || (S.on === 'whole' ? 'reported done' : `${yours.length} accepted`) + (ruleCount(S.plan) && ` · ${ruleCount(S.plan)}`)
  const after = {
    asked: `<p>You asked for changes at 9:20 AM.${tell()}</p>${quote(A[S.on]?.words || sampleWords('plan1'))}`,
    approved: `<p>Nobody is assigned yet.${tell()}</p>`,
    accepted: S.on === 'whole' ? `<p>You accepted this Voyage at ${answered()}.</p>` : '',
    stepnext: today() ? `<p>${tell().trim()}</p>` : '',
    sentback: today() ? `<p>${tell().trim()}</p>` : '',
    stepfailed: '',
    replan: A.renew?.sent && A.renew.choice === 'back' ? `<p>You asked for changes at ${pressedAt('renew')}.</p>${quote(A.renew.words)}` : '',
    paused: today() ? '<p>Marlotte can’t pause part of a plan yet.</p>' : A.change?.sent ? `<p>You asked for changes at ${pressedAt('change')}. The step stays on hold.</p>${quote(A.change.words)}` : '',
  }[s] || ''
  const plan = ['none', 'question'].includes(s) ? '<section aria-labelledby="plan"><h2 id="plan">Plan</h2><p class="nothing">No plan yet.</p></section>'
    : `<section aria-labelledby="plan"><h2 id="plan">Plan <small>${count(rows.length, 'step')} · ${sub}</small></h2><ol class="plan">${rows.map(r => `<li><span class="n" aria-hidden="true">${r.n}</span><div><p>${r.title}</p>${r.held ? `<small>${roleLink(r.who)}</small>` : ''}</div>${r.words ? phase(r.glyph, r.words, r.tone) : ''}${r.note || r.under ? `<div class="note">${r.note || ''}${r.under ? `<small>${r.under}</small>` : ''}</div>` : ''}</li>`).join('')}</ol>${pageLink()}<p class="history">${go('out:Below Deck', 'Full history in Below Deck', 'link')}</p></section>${rules() ? cites(S.plan) : ''}`
  // An accepted step with a failed check keeps that note in the plan and isn't listed here as a clean outcome.
  const good = ['none', 'question'].includes(s) ? [] : yours.filter(r => !r.note && !r.loose)
  const outcomes = good.length ? `<section aria-labelledby="outcomes"><h2 id="outcomes">Outcomes so far</h2><ul class="rows">${good.map(r => `<li data-tone="success">${icon('done')}<span>${e(promise(r) || r.title)}</span></li>`).join('')}</ul></section>` : ''
  const early = ['none', 'question'].includes(s), answers = pair.filter(on => A[on]?.sent)
  const ruled = [...(early ? [] : today() ? [[e(now('who')), '9:08 AM']] : path.some(on => Q[on]?.sent && !Q[on].skipped) || !Object.keys(Q).length ? [[`Your quiz answers are now ${rules() ? go('ship/open', 'decisions', 'link') : 'decisions'}.`, '9:08 AM']] : []), ...(early || !S.later ? [] : decidedAgain(false)), ...(early || S.plan !== 2 || straight() ? [] : [['You asked for changes to the 3-step plan.', '9:20 AM · The plan has changed since']]),
    ...(early || ['plan', 'asked'].includes(s) ? [] : [[`The ${rows.length}-step plan is approved.`, at]]), ...(early || !S.later ? [] : decidedAgain(true)), ...((waitingOn() || S.change?.approved) && freshWords() ? [[e(freshWords()), minute(S.change.base)]] : []), ...(A.rule?.sent ? [[`${story.ask} ${e(ruleAsk().options.find(o => o.id === A.rule.choice)?.title || A.rule.words)}.`, '2:31 PM']] : []), ...answers.map(on => [`${spec(on).title} ${e(spec(on).options.find(o => o.id === A[on].choice)?.title || A[on].words)}`, pressedAt(on)])]
  const decided = ruled.length ? `<section aria-labelledby="decided"><h2 id="decided">Decided</h2><ul class="rows">${ruled.map(([t, w]) => `<li><span>${t}</span><small>${w}</small></li>`).join('')}</ul></section>` : ''
  return `${s === 'offline' ? lost() : ''}${head(byline(said[0], said[1]))}<div class="columns"><div class="left">${needsYou(waiting())}${after ? `<div class="after">${after}</div>` : ''}${evidence()}</div><div class="right">${plan}</div><div class="left rest">${outcomes}${decided}</div></div>`
}

const approvedAt = (r = S.plan) => r === S.change?.next ? pressedAt('renew') : ({ 1: '9:20 AM', 4: '2:31 PM', 7: '2:31 PM' })[r] || '9:40 AM'
// Today the app lists the Voyage's pictures here, by title and place in the journal, and nowhere else.
function evidence() {
  S.art = []
  if (!today() || inGarden() || ['none', 'question', 'plan', 'asked', 'approved', 'offline'].includes(S.status) || (S.status === 'work' && S.on === 'setting')) return ''
  const waits = ['step', 'sentback'].includes(S.status) || S.status === 'two' ? [S.status === 'two' ? 'send2' : S.on, ...(mate() ? [mate()] : [])] : []
  const seen = S.on === 'whole' ? ['setting', 'send', 'skip', 'test'] : [...new Set([...accepted(['stepnext', 'accepted'].includes(S.status)), ...waits.map(stepOf)])].filter(id => pictures[id])
  const seq = { setting: 118, send: 164, skip: 187, test: 203 }
  S.art = seen.flatMap(id => pictures[id === 'skip' && (S.on === 'failing' || yes('failing')) ? 'failing' : id](hours[S.plan], S.on === 'returned' && stepOf('returned') === id).now.map((p, i) => ({ svg: p.svg, title: p.caption, seq: seq[id] + i }))).sort((a, b) => b.seq - a.seq)
  const row = (p, i) => `<li><span>${p.title} <small>· #${p.seq}</small></span><button type="button" class="outline" data-picture="${i}" aria-label="Screenshot: ${p.title}">Screenshot</button></li>`
  const old = S.art.slice(3)
  return `<section aria-labelledby="shots"><h2 id="shots">Visual evidence</h2><ul class="shots">${S.art.slice(0, 3).map(row).join('')}</ul>${old.length ? `<details class="older"><summary data-older>Earlier reviews (${old.length})</summary><ul class="shots">${old.map((p, i) => row(p, i + 3)).join('')}</ul></details>` : ''}</section>`
}

// Anything the owner answers

function spec(on) {
  const approve = r => ({
    title: 'Approve this plan?', since: { 1: '9:12 AM', 5: '9:15 AM', 6: '10:05 AM' }[r] || '9:31 AM', voyage: away[on] || voyage, plan: r,
    options: [{ id: 'accept', title: 'Approve', rec: true, text: 'First mate can assign these steps. You’ll be asked after each one.' }, { id: 'back', title: 'Ask for changes', text: 'First mate makes a new plan for you to approve.', words: true }],
    done: a => a.choice === 'accept' ? `Approved at ${pressedAt()}. Nobody is assigned yet.${tell()}` : a.choice === 'back' ? `Changes asked for at ${pressedAt()}.${tell() || ' First mate has your words.'}` : `Recorded at ${pressedAt()}.${tell() || ' First mate has your words.'}`,
  })
  const ask = (title, since, at, options, extra = {}) => ({ title, since, voyage, options, done: () => `Recorded at ${at}.${tell() || ' First mate has your answer.'}`, ...extra })
  if (on === 'others') return othersSpec()
  if (on === 'plan1') return approve(1)
  if (on === 'plan2') return approve(2)
  if (away[on] && on !== 'columns') return approve(on === 'clear' ? 5 : 6)
  if (on === 'change') return ask('Change the plan?', '2:22 PM', pressedAt(on), [{ id: 'accept', title: 'Approve new plan', rec: true, text: 'Adds “Record a cancelled class” first.' }, { id: 'drop', title: 'Leave cancelled classes out', text: 'Removes that step. Students may be reminded about a class that isn’t happening.' }, { id: 'back', title: 'Ask for changes', text: 'The step stays on hold meanwhile.', words: true }], { plan: 4,
    done: a => ({ accept: `New plan approved at ${pressedAt(on)}.`, drop: `Recorded at ${pressedAt(on)}. The plan is now 3 steps, and the work on hold is kept.` })[a.choice] || `Changes asked for at ${pressedAt(on)}. First mate has your words.` })
  if (on === 'rule') return ruleAsk()
  if (on === 'renew') return renewSpec()
  if (on === 'who') return ask(quiz.who.title, '9:06 AM', '9:08 AM', quiz.who.options.map(({ id, title, rec, text }) => ({ id, title, rec, text })))
  if (on === 'teacher') return ask('Should the reminder name the teacher?', '2:10 PM', '2:14 PM', [{ id: 'yes', title: 'Name the teacher', rec: true }, { id: 'no', title: 'Time and place only' }])
  if (on === 'late') return ask('What if someone books after 6 PM?', '2:12 PM', '2:15 PM', [{ id: 'now', title: 'Send it right away', rec: true }, { id: 'none', title: 'Skip the reminder' }])
  if (on === 'columns') return ask('Which columns should we keep?', 'yesterday, 4:10 PM', '9:03 AM', [{ id: 'two', title: 'Name and email', rec: true }, { id: 'all', title: 'Every column in the file' }], { voyage: other })
  const bad = on === 'failing', whole = on === 'whole', back = () => `Sent back at ${answered()}${whole ? `: ${step[A.whole.step]?.title}` : ''}.${tell() || ' First mate has your words.'}`
  const left = () => whole ? '' : stepsLeft() ? ` ${count(stepsLeft(), 'step')} left.` : ' Every step is accepted.'
  return {
    title: `Accept “${whole ? voyage : step[stepOf(on)].title}”?`, since: finished(on), voyage, result: true, bad,
    options: [{ id: 'accept', title: 'Accept', rec: !bad && !today() && !missed().length, text: acceptLine(), warn: bad ? failWords() : '' }, { id: 'back', title: 'Send back', text: whole ? 'Pick the step that should change. The others stay done.' : 'The step stays open.', words: true, step: whole }],
    done: a => a.choice === 'accept' ? `Accepted at ${answered()}${withFail(bad)}${left()}${tell()}` : back(),
  }
}
const pressedAt = (on = S.on) => ({ plan1: '9:20 AM', plan2: '9:40 AM', who: '9:08 AM', teacher: '2:14 PM', late: '2:15 PM', columns: '9:03 AM', clear: '9:18 AM', cited: '10:10 AM', change: '2:31 PM', rule: '2:31 PM', others: S.later && later(othersSince(), 4), renew: S.change && later(minute(S.change.base), 9) })[on] || answered(on)
// v28 records an acceptance once Accept is chosen. Today's record needs a written judgment, and Marlotte never writes one for the owner.
const needsWhy = (q, a) => today() && q.result && a.choice === 'accept'
const wordsLabel = (q, a) => a.choice === 'back' ? 'What should change?' : a.choice === 'accept' ? (needsWhy(q, a) ? 'Why do you accept it?' : 'Anything to add?') : q.result || q.plan ? 'In your words' : 'Or in your words'
const locked = () => locks.includes(S.status)
// What is still missing before this can be recorded. A yes to a result or plan always needs a choice; a question can be answered in words.
function missing(q, a) {
  const words = (a.words || '').trim(), o = q.options.find(x => x.id === a.choice)
  if (!o) return q.result || q.plan ? (words ? `Choose ${q.options.map(x => x.title).join(' or ')}.` : ' ') : words ? '' : ' '
  if (o.step && !a.step) return 'Pick the step that should change.'
  if (o.words && !words) return 'Say what should change.'
  if (needsWhy(q, a) && !words) return 'Say why you accept it.'
  return ''
}
// Words that never reached the Engine. They stay with what they were about until the owner moves them here.
const kept = (words, extra = '') => `<div class="kept"><p>Your words, not recorded</p>${quote(words)}${extra}</div>`
function unsent() {
  const old = S.on === 'plan2' && !A.plan1?.sent && !A.plan1?.used ? A.plan1?.words : '', words = A[S.on]?.kept || old
  return words ? kept(words, act('use', 'Use these words', 'outline')) : ''
}
function form(q) {
  const a = A[S.on] ||= {}, lock = locked()
  const option = o => `<label data-option><input type="radio" name="answer" value="${o.id}" ${a.choice === o.id ? 'checked' : ''}><span><span class="name">${o.title}${o.rec ? ' <small data-recommended>Recommended</small>' : ''}</span>${o.warn ? `<span class="warn">${icon('refused')}${o.warn}</span>` : ''}${o.text ? `<span class="about">${o.text}</span>` : ''}</span></label>`
  const which = q.options.some(o => o.step && o.id === a.choice) ? `<fieldset class="which" ${lock ? 'disabled' : ''}><legend>Which step?</legend>${steps().map(p => `<label><input type="radio" name="step" value="${p.id}" ${a.step === p.id ? 'checked' : ''}><span>${p.title}</span></label>`).join('')}</fieldset>` : ''
  return `<form id="answer" class="answer" data-answer aria-labelledby="answer-title"><h2 id="answer-title">Your answer</h2>${q.result && !q.options[0].rec && !today() ? `<p class="hint">No recommendation from First mate${missed().length ? ', because one rule wasn’t checked' : ''}.</p>` : ''}${lock ? '' : unsent()}
    <fieldset class="options" aria-labelledby="answer-title" ${lock ? 'disabled' : ''}>${q.options.map(option).join('')}</fieldset>${which}
    ${lock && !a.words ? '' : `<label for="words" class="words">${wordsLabel(q, a)}</label><textarea id="words" rows="3" ${lock ? 'readonly' : ''} aria-describedby="missing">${e(a.words || '')}</textarea>`}</form>${foot(q)}`
}
function foot(q) {
  const a = A[S.on] ||= {}, s = S.status, o = q.options.find(x => x.id === a.choice), need = missing(q, a)
  const apart = q.voyage !== voyage, back = go(!apart ? after() : S.on === 'others' ? laterPlace('home') : S.on === 'cited' ? 'home/accepted' : 'home/start', apart ? 'Home' : 'Open Voyage', 'link')
  const receipt = today() ? '' : go('out:Receipt', 'Receipt', 'link') + ' ', chose = `You chose ${o ? o.title : 'your own words'} at ${pressedAt()}.`
  const also = q.result && mate() && !A[mate()]?.sent ? go(`review/open?on=${mate()}&plan=${S.plan}`, `Open “${step[stepOf(mate())].title}”`, 'primary') : ''
  const said = {
    recording: '<p role="status">Recording…</p>',
    held: `<p>${chose} Not recorded yet. It will be sent when the connection is back.</p>`,
    resend: `<p>${chose} Not recorded yet. This Mac couldn’t save your answer. Marlotte will try again.</p>`,
    unknown: `<p>${chose} ${S.checked ? `Still unknown at ${later(pressedAt(), 2)}. Nothing was sent again.` : 'Checking whether it was recorded…'}</p>${act('check', 'Check again', 'outline')}`,
    earlier: `<p>Your earlier answer was recorded: “${q.result ? 'Accept' + (today() ? '. ' + written[keyOf(S.on)].accept : '') : q.plan ? 'Approve' : q.options[0].title}”. This one wasn’t.</p><p>${back}</p>`,
    recorded: `<p>${icon('done')}<span>${q.done(a)}</span></p>${also}<p>${receipt}${back}</p>`,
  }[s]
  const again = { refused: 'The Engine refused it. Try again if you still mean it.', restart: 'Marlotte closed before this finished. Try again if you still mean it.', nosave: 'This Mac couldn’t save your answer. Try again.' }[s]
  if (said) return `<div class="foot" data-settled><div class="said" id="said" tabindex="-1" ${s === 'unknown' ? 'role="status"' : ''}>${said}</div></div>`
  return `<div class="foot">${again ? `<p class="refused" id="said" tabindex="-1" role="alert"><strong>Not recorded.</strong> ${again}</p>` : ''}${s === 'offline' ? '<p class="hint">You can answer now. It will be sent when the connection is back.</p>' : ''}
    ${act('record', need && !o ? 'Choose an answer' : 'Record answer' + key('⌘↵'), 'primary', `${need ? 'aria-disabled="true"' : ''} aria-describedby="chosen missing"`)}<span id="chosen">${o ? o.title + (o.id !== 'accept' || !q.result ? '' : q.bad ? ', with 1 check failed' : missed().length ? `, with ${looseWords}` : '') : ''}</span><span class="hint" id="missing" role="status">${need.trim()}</span>${act('jump', 'Your answer', 'quiet jump')}</div>`
}
// Where the Voyage stands once this answer is recorded.
function after() {
  const a = A[S.on] || {}, plan = `plan=${S.plan}`
  if (S.on === 'who') return 'overview/none'
  if (S.on === 'rule') return 'overview/work?on=send&plan=2'
  if (S.on === 'others') return laterPlace('home')
  if (S.on === 'renew') return renewed()
  if (pair.includes(S.on)) return `overview/${stillOpen().some(on => on !== S.on) ? 'decision' : 'work'}?${plan}`
  if (S.on === 'change') return a.choice === 'back' ? 'overview/paused' : `overview/work?on=send&plan=${a.choice === 'drop' ? 7 : 4}`
  const took = a.choice === 'accept' || S.status === 'earlier'
  if (S.screen === 'sitting') return (took ? 'overview/approved?' : 'overview/asked?') + `on=${S.on}&${plan}`
  const at = `on=${S.on}&${plan}${S.from ? '&from=' + S.from : ''}`, other = mate()
  if (S.on === 'whole') return `overview/${took ? 'accepted' : 'sentback'}?${at}&choice=${took ? 'accept' : 'back&step=' + a.step}`
  if (other && !A[other]?.sent) return `overview/two?${at}`
  if (!took) return `overview/sentback?${at}`
  if (other && !yes(other)) return `overview/sentback?on=${other}&${plan}`
  return `overview/${stepsLeft() ? 'stepnext' : 'accepted'}?${at}`
}
// Where the Voyage stands while a result is open, then once it is answered.
const standing = () => settled.includes(S.status) ? after() : `overview/${S.on === 'whole' ? 'ready' : twin[S.on] ? 'two' : 'step'}?on=${S.on}&plan=${S.plan}${S.from ? '&from=' + S.from : ''}`
// A plan, result or question that changed while it was being read. It asks nothing any more, so this stands in for its title.
function replaced(q) {
  const words = (A[S.on]?.words || '').trim()
  const [title, what, button] = q.plan ? ['This plan was replaced', `The plan changed${S.on === 'plan1' ? ' at 9:31 AM,' : ''} before your answer was recorded.`, S.on === 'plan1' ? go('sitting/open?on=plan2', 'Open new plan', 'primary') : act('again', 'Open new plan', 'primary')]
    : q.result ? ['This result was replaced', `A newer result arrived at ${S.on === 'whole' ? '5:50 PM' : times[stepOf(S.on)].again}, before your answer was recorded.`, act('again', 'Open new result', 'primary')]
      : ['This question was replaced', 'First mate changed the question before your answer was recorded.', act('again', 'Open new question', 'primary')]
  return `<h1 tabindex="-1">${title}</h1><div class="replaced"><p id="said" tabindex="-1" role="status">${what}</p>${button}</div>${words ? kept(words) : ''}`
}
function needsEyebrow(q) {
  const over = [...settled, 'newer'].includes(S.status), at = steps().findIndex(p => p.id === stepOf(S.on)) + 1
  const since = today() ? '' : `waiting since ${q.since}`
  const about = q.result ? [over ? '' : since, S.on === 'whole' ? '' : `Step ${at} of ${steps().length}`].filter(Boolean).join(' · ') : over ? '' : today() ? (q.plan ? '' : `asked ${q.since}`) : `waiting since ${q.since}`
  return over && !about ? '' : `<p class="eyebrow">${over ? '' : `<span data-diamond>${icon('diamond')}</span>Needs you`}${about && !over ? ' · ' : ''}${about}</p>`
}
// `same` marks a step the new plan doesn't change, so a phone shows only its title.
const planText = p => `<li ${p.same ? 'data-same' : p.held?.startsWith('On hold') && !p.mark ? 'data-paused' : ''}><span class="n" aria-hidden="true">${p.n}</span><div><p>${p.title}${p.mark ? ` <span class="mark-word">${p.mark}</span>` : ''}</p><p class="outcome">${e(promise(p))}</p>${p.was ? `<small>Before: ${p.was}</small>` : ''}${p.held && !settled.includes(S.status) ? `<small>${p.held}</small>` : ''}</div><small>${names[p.who]}</small></li>`

function sitting() {
  const s = S.status, q = spec(S.on)
  if (s === 'loading' || s === 'failed') return `<div class="top"><h1 tabindex="-1">Sitting</h1></div>` + (s === 'loading' ? loading : failed)
  if (s === 'none') return `<div class="top"><h1 tabindex="-1">Sitting</h1></div><p class="nothing" id="calm" tabindex="-1">Nothing needs you in this Voyage.</p><p class="then">${go('overview/work', 'Open Voyage', 'outline')}</p>`
  if (S.on === 'change' && today()) return `<div class="top"><h1 tabindex="-1">Sitting</h1></div><p class="unavailable">Marlotte can’t pause part of a plan yet.</p><p class="then">${go('overview/work', 'Open Voyage', 'outline')}</p>`
  if (S.on === 'rule' && !rules()) return `<div class="top"><h1 tabindex="-1">Sitting</h1></div><p class="unavailable">${today() ? `${ship} can’t keep rules yet.` : 'This Engine is too old to keep rules.'}</p><p class="then">${go('overview/work', 'Open Voyage', 'outline')}</p>`
  const asked = S.on === 'plan2' && A.plan1?.sent && A.plan1.words ? `<p class="asked">You asked: “${e(A.plan1.words)}”</p>` : ''
  const body = q.plan ? `${asked}<ol class="plan full" ${[4, S.change?.next].includes(q.plan) ? 'data-brief' : ''}>${plans[q.plan].map((p, i) => planText({ ...p, n: i + 1, same: p.same || (q.plan === 4 && !p.mark && p.id !== 'skip') })).join('')}</ol>${cites(q.plan)}${guesses(q.plan)}${pageLink(q.plan)}${settled.includes(s) || s === 'newer' ? '' : `<dl class="facts"><dt>If you wait</dt><dd>${S.on === 'change' || (S.on === 'renew' && S.change.hold.length) ? 'The other steps carry on.' : S.on === 'renew' ? 'The approved plan carries on.' : 'Nothing starts.'}</dd></dl>`}` : q.rule ? `<p class="yours"><small>Your rule, ${decided.length.at}</small><q>${e(decided.length.said)}</q></p>` : ''
  const lead = S.on === 'others' ? e(othersLead()) : q.rule ? ruleLead() : S.on === 'renew' ? e(changedWords()) : q.plan && say.plan ? say.plan : q.plan > 3 ? { 4: 'Carpenter found that the calendar doesn’t record cancelled classes. “Skip cancelled classes” can’t work without it.', 5: 'Students see how to cancel, and by when, on every class.', 6: 'Teachers hear when the last place is booked.' }[q.plan] : q.plan ? `Students get a reminder at ${hours[q.plan]} PM the evening before class.` : ''
  const page = `<div class="top">${s === 'newer' ? replaced(q) : `${needsEyebrow(q)}<h1 tabindex="-1">${q.title}</h1>${lead ? `<p class="line">${lead}</p>` : ''}${q.plan && ruleCount(q.plan) ? `<p class="hint">${ruleCount(q.plan)}</p>` : ''}`}</div>${body}${s === 'newer' ? '' : form(q)}`
  const mine = pair.includes(S.on), rows = mine ? pair.filter(on => on === S.on ? !settled.includes(s) : !A[on]?.sent || S.landed === on) : []
  const past = mine && pair.find(on => on !== S.on && A[on]?.sent && S.landed !== on)
  const was = past ? `<p class="was" role="status">${icon('done')}<span>“${spec(past).title}” ${spec(past).done().replace('Recorded', 'recorded').replace(tell(), '')} ${today() ? '' : go('out:Receipt', 'Receipt', 'link')}</span></p>` : ''
  const listed = rows.length > 1 || (rows.length && settled.includes(s))
  return `${isOffline() ? lost() : ''}${was}${listed ? `<div class="sit">${decisions(rows)}<div class="card">${page}</div></div>` : page}`
}
// v27's list: every decision waiting on the owner in this Voyage, longest-waiting first.
function decisions(rows) {
  const state = on => on !== S.on ? (S.landed === on ? ['done', 'Recorded'] : A[on]?.flying ? ['pending', 'Recording'] : ['diamond', '']) : { recording: ['pending', 'Recording'], unknown: ['pending', 'Outcome unknown'], held: ['clock', 'Not recorded yet'], resend: ['clock', 'Not recorded yet'], refused: ['refused', 'Not recorded'], restart: ['refused', 'Not recorded'], nosave: ['refused', 'Not recorded'] }[S.status] || ['diamond', '']
  const list = `<ul>${rows.map(on => { const [glyph, words] = state(on); return `<li>${go(`sitting/open?on=${on}&plan=${S.plan}`, `<span data-glyph="${glyph}">${icon(glyph)}</span><span>${spec(on).title}<small>${words || (today() ? 'Asked ' : 'Waiting since ') + spec(on).since}</small></span>`, '', on === S.on ? `aria-current="true"` : '')}</li>` }).join('')}</ul>`
  const open = rows.filter(on => on !== S.landed).length
  S.phone = innerWidth < 768
  return S.phone ? `<details class="decisions" ${S.listed ? 'open' : ''}><summary data-list>${rows.includes(S.on) ? `${spec(S.on).title} <small>${rows.indexOf(S.on) + 1} of ${rows.length}</small>` : count(open, 'open decision')}</summary>${list}</details>`
    : `<section class="decisions" aria-labelledby="open-decisions"><h2 id="open-decisions">Open decisions ${chip(open)}</h2>${list}</section>`
}

// The result: v28's acceptance page, with what it looks like before what it says

function review() {
  const s = S.status, on = S.on, hour = hours[S.plan]
  const bare = `<div class="top"><p class="eyebrow">Review</p><h1 tabindex="-1">${voyage}</h1></div>`
  if (s === 'loading') return bare + loading
  if (s === 'failed') return bare + failed
  if (s === 'none') return bare + `<div class="blank"><p>No result yet. 1 of ${steps().length} steps is accepted.</p>${go('overview/work?plan=' + S.plan, 'Open Voyage', 'outline')}</div>`
  const q = spec(on), key = keyOf(on), back = on === 'returned', failedNow = on === 'failing'
  const list = back ? (key === 'failing' ? checks.skip(hour) : [fixedCheck[key], ...checks[key](hour)]) : checks[key](hour)
  const who = steps().find(p => p.id === stepOf(on))?.who || 'carpenter'
  const lead = back ? written[key].fixed : say.review ? say.review(key) : { setting: promise(step.setting), send: 'The reminder ' + arrives(`at ${hour} PM the evening before class`), skip: 'A cancelled class doesn’t send a reminder.', failing: 'The reminder checks for cancelled classes before it’s sent.', test: 'Surveyor tried the whole reminder as a student would.', whole: `${now('who')} The reminder ${arrives(`at ${hour} PM the evening before class`)}` }[key]
  const drawn = list => list?.filter(Boolean), all = pictures[key]?.(hour, back) || {}, sets = { now: drawn(all.now) || [], before: drawn(all.before) }, set = S.pics === 'before' && sets.before || sets.now
  S.art = set.map(p => ({ svg: p.svg, title: p.caption }))
  const toggle = !sets.before ? '' : `<div class="segment" role="radiogroup" aria-label="Pictures">${[['before', 'Before'], ['now', 'Now']].map(([v, w]) => `<button type="button" role="radio" aria-checked="${S.pics === v}" tabindex="${S.pics === v ? 0 : -1}" data-pics="${v}">${w}</button>`).join('')}</div>`
  const shown = on === 'nopictures' || !set.length ? '' : `${toggle}<div class="pictures">${set.map((p, i) => `<figure><button type="button" data-picture="${i}" aria-label="Enlarge: ${p.caption}">${p.svg}</button><figcaption>${p.caption}</figcaption></figure>`).join('')}</div>`
  const preview = on === 'preview' ? `<p>${go('out:Preview build', 'Open preview ' + icon('open'), 'outline')}</p>` : on === 'nopreview' ? '<p class="nothing">No working preview yet.</p>' : ''
  const bad = list.filter(c => !c.ok).length, builder = list.filter(c => !c.independent).length
  // Today a check is a command and an exit code. The count is recorded; what it means in plain words is not.
  const checked = today() ? `<p>${!bad ? count(list.length, 'check') + ' passed' : list.length === 1 ? '1 check failed' : `${bad} of ${count(list.length, 'check')} failed`}</p>${builder ? `<small>${builder} checked by its builder</small>` : ''}`
    : `<p>Surveyor checked these</p><ul class="checked">${list.map(c => `<li data-ok="${c.ok}">${icon(c.ok ? 'done' : 'refused')}<span><span class="visually-hidden">${c.ok ? 'Passed: ' : 'Failed: '}</span>${c.text}</span>${c.independent ? '' : '<small>Checked by its builder</small>'}</li>`).join('')}</ul>${['send', 'whole'].includes(key) || (key === 'test' && !back) ? `<p class="not">${say.not ?? 'Not checked: Android phones.'}</p>` : ''}`
  const wait = settled.includes(S.status) ? '' : ifYouWait(), kept = on === 'whole' ? '' : resultRules(stepOf(on), who)
  // Each fact shows only when a record supplies it.
  const facts = [...(on === 'allows' && !today() ? allows : []), ...(wait ? [['If you wait', wait]] : []), ['Checked', checked], ...(kept ? [['Rules', kept]] : [])], commands = list.filter(c => c.command)
  const evidence = `<details ${S.detail ? 'open' : ''}><summary>Evidence and checks</summary><dl class="technical">${commands.length ? `<dt>Commit</dt><dd><code>0000000 (sample)</code></dd><dt>Commands</dt><dd>${commands.map(c => `<p><code>${c.command}</code> <small>exit ${c.ok ? 0 : 1} · ${names[c.by]}</small></p>`).join('')}</dd>` : ''}<dt>Changed files</dt><dd>${changedFiles.map(f => `<p><code>${f}</code></p>`).join('')}</dd></dl></details>`
  return `${isOffline() ? lost() : ''}<div class="top">${s === 'newer' ? replaced(q) : `${needsEyebrow(q)}<h1 tabindex="-1">${q.title}</h1>`}<p class="line">${e(lead)}</p>${failedNow ? `<p class="warn">${icon('refused')}<span>${failWords()}</span></p>` : missed().map(x => `<p class="warn" data-loose>${icon('pending')}<span>1 rule not checked: ${e(ruleText(x))}</span></p>`).join('')}${on === 'whole' ? `<p class="when">Finished ${q.since}</p>` : `<div class="byline">${face(who)}<small>${names[who]} · finished ${q.since}</small></div>`}${back ? `<p class="asked">You asked: “${e(A[S.from].words)}”</p>` : ''}</div>
  ${today() || !(shown || preview) ? '' : `<section class="look" aria-label="Pictures">${shown}${preview}</section>`}
  <dl class="facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>${evidence}${s === 'newer' ? '' : form(q)}`
}

// The frame, as v28 draws it, with v29's Crew group

// An accepted step's result keeps the choices it was made with.
const views = { home, overview, sitting, review: () => S.change && !['redo', 'whole'].includes(base(S.on)) && (S.plan !== S.change.next || steps().find(p => p.id === stepOf(S.on))?.same) ? under(S.change.was, review) : review(), quiz: planning.quiz, page: planning.page, ship: planning.ship }
function rail() {
  const scr = S.screen, s = S.status, apart = scr === 'sitting' && away[S.on], inVoyage = !['home', 'ship'].includes(scr) && !apart
  const item = (to, glyph, words, on, extra = '', name = '') => `<li class="nav" role="treeitem" tabindex="-1" data-go="${to}" ${on ? 'aria-current="page"' : ''} ${name ? `aria-label="${name}"` : ''}>${glyph}<span>${words}</span>${extra}</li>`
  const fresh = scr === 'home' && ['empty', 'loading', 'failed'].includes(s), exists = inVoyage || !['start', 'sent', 'notsent', 'clear'].includes(s) && !(apart && S.on === 'clear')
  const sign = (glyph, words, kind = 'data-sign') => `<span ${kind} role="img" aria-label="${words}">${icon(glyph)}</span>`, wait = sign('diamond', 'Needs you', 'data-diamond')
  const waits = scr === 'quiz' && (today() || S.editing) ? false : inVoyage ? (scr === 'overview' ? waiting().length : ['open', 'offline', 'newer', ...retries, ...(scr === 'quiz' ? ['reading', 'confirm', 'changed'] : [])].includes(s) && scr !== 'page') : scr === 'home' && ['question', 'resumed', 'paused', 'rule', 'plan', 'decision', 'step', 'two', 'ready', 'many', 'offline'].includes(s) || scr === 'home' && ['replan', 'newplan'].includes(s) && waiting().some(n => n.from === voyage) || scr === 'ship' && s === 'needs' && !A.rule?.sent
  const open = pair.includes(S.on) || s === 'decision' ? stillOpen().filter(on => scr === 'overview' || on !== S.on || waits).length : +!!waits
  // The other finished step still waits after this one is answered.
  const mateWaits = scr === 'review' && settled.includes(s) && mate() && !A[mate()]?.sent
  const mark = waits || mateWaits ? wait : s === 'stepfailed' ? sign('refused', 'Failed', 'data-bad') : ['work', 'fixing', 'quiet', 'stale', 'stepnext', 'reassigned', 'replan'].includes(s) || (scr === 'review' && settled.includes(s) && /stepnext/.test(after())) ? sign('running', 'Running') : s === 'accepted' || (scr === 'review' && settled.includes(s) && /accepted/.test(after())) ? sign('done', 'Done', 'data-ok') : icon('voyage')
  const before = ['open', 'offline'].includes(s)
  const onNow = apart && S.on === 'others' ? laterPlace('overview') : scr === 'ship' ? { fixing: 'overview/fixing', needs: 'overview/rule', unchecked: 'overview/stepnext?on=unchecked' }[A.rule?.sent ? '' : s] || S.onNow || 'overview/work' : scr === 'quiz' && S.editing ? S.editing.now : scr === 'quiz' ? `overview/${s === 'done' || s === 'none' ? 'none' : 'question'}` : scr === 'page' ? `overview/${before ? 'plan' : 'work'}?plan=${S.plan}` : scr === 'overview' ? here() : scr === 'sitting' ? (settled.includes(s) ? after() : `overview/${S.on === 'who' ? 'question' : S.on === 'change' ? 'paused' : S.on === 'rule' ? 'rule' : S.on === 'renew' ? 'newplan' : pair.includes(S.on) ? 'decision' : 'plan'}?plan=${S.plan}`) : standing()
  const near = scr === 'overview' ? { none: 'sent', asked: 'sent', approved: 'work', stepfailed: 'work', reassigned: 'work', fixing: 'work' }[s] || (statuses.home[s] ? s : 'start') : scr === 'quiz' ? (s === 'done' || s === 'none' ? 'sent' : left().length < path.length ? 'resumed' : 'question') : scr === 'page' ? (before ? 'plan' : 'work') : S.on === 'cited' ? (s === 'recorded' ? 'accepted' : 'cited') : S.on === 'clear' && s !== 'recorded' ? 'clear' : S.on === 'change' ? 'paused' : S.on === 'rule' ? 'rule' : pair.includes(S.on) ? (stillOpen().some(on => on !== S.on || s !== 'recorded') ? 'decision' : 'work') : s === 'recorded' ? 'start' : S.on === 'who' ? 'question' : S.on.startsWith('plan') ? 'plan' : 'start'
  const homeTo = apart && S.on === 'others' ? laterPlace('home') : scr === 'quiz' && S.editing ? S.editing.home : scr === 'ship' ? S.homeTo || 'home/quiet' : S.on === 'renew' && scr === 'sitting' && !settled.includes(s) ? 'home/newplan' : ['change', 'rule', 'renew'].includes(S.on) && settled.includes(s) ? after().replace('overview', 'home') : scr === 'review' ? standing().replace('overview', 'home') : `home/${scr === 'home' ? s : near}?on=${s === 'approved' ? 'setting' : S.on}&plan=${S.plan}${S.from ? '&from=' + S.from : ''}`
  const pending = ['replan', 'newplan'].includes(s), item2 = kind => waiting().find(n => n.from === voyage && n.go.startsWith(kind))
  const reviewable = scr === 'review' || (scr === 'overview' && pending && !!item2('review')) || ['ready', 'step', 'sentback', 'accepted'].includes(s) || (s === 'two' && !!waiting().length)
  const quizzing = scr === 'quiz' || (scr === 'overview' && s === 'question' && !today()), asks = quizzing ? 'Quiz' : 'Sitting'
  const inSitting = ['sitting', 'quiz'].includes(scr) || (scr === 'overview' && ['question', 'plan', 'decision', 'paused', 'rule'].includes(s) && waiting().length) || (scr === 'overview' && pending && !!item2('sitting'))
  const kids = `<ul role="group">${item(onNow, icon('overview'), 'Overview', scr === 'overview')}${inSitting ? item(['sitting', 'quiz'].includes(scr) ? here() : pending ? item2('sitting').go : waiting()[0].go, icon('sitting'), asks, ['sitting', 'quiz'].includes(scr), open ? (quizzing ? wait : `<span data-count aria-hidden="true">${open}</span>`) : '', open ? (quizzing ? 'Quiz, needs you' : `Sitting, ${count(open, 'open decision')}`) : `${asks}, nothing needs you`) : ''}${reviewable ? item(scr === 'review' ? here() : pending ? item2('review').go : ['ready', 'step', 'two'].includes(s) ? waiting()[0].go : `review/recorded?on=${S.on}&plan=${S.plan}&choice=${s === 'accepted' ? 'accept' : 'back'}${A[S.on]?.step ? '&step=' + A[S.on].step : ''}${S.from ? '&from=' + S.from : ''}`, icon('review'), 'Review', scr === 'review') : ''}${scr === 'page' ? item(here(), icon('page'), 'Page', true) : ''}</ul>`
  const mine = !exists || fresh ? '' : inVoyage ? `<li class="nav" role="treeitem" tabindex="-1" data-go="${onNow}" aria-expanded="true" aria-label="${voyage}"><span data-row>${mark}<span>${voyage}</span></span>${kids}</li>` : item(scr === 'ship' || S.on === 'others' ? onNow : apart || s === 'cited' ? 'overview/accepted' : `overview/${s === 'many' ? 'step' : statuses.overview[s] ? s : 'work'}?on=${S.on}&plan=${S.plan}${S.from ? '&from=' + S.from : ''}`, mark, voyage)
  S.homeTo = homeTo; S.onNow = onNow
  return `<nav id="rail" aria-label="${ship}"><ul role="tree" aria-label="${ship}">${item(scr === 'home' ? here() : homeTo, icon('home'), 'Home', scr === 'home')}${item('out:Conversations', icon('conversation'), 'Conversations')}${today() ? '' : item(scr === 'ship' ? here() : 'ship/open', icon('decided'), 'Decisions', scr === 'ship')}
  <li role="none" data-rail-label aria-hidden="true">Voyages</li>${mine}${fresh ? '' : item(scr === 'sitting' && ['columns', 'others'].includes(S.on) ? here() : 'out:Overview', S.later ? othersWaiting().length ? wait : othersHeld() ? icon('voyage') : sign('running', 'Running') : inGarden() || A.columns?.sent || s === 'quiet' ? sign('running', 'Running') : wait, other, scr === 'sitting' && ['columns', 'others'].includes(S.on))}${['clear', 'cited'].includes(apart ? S.on : s) ? item(apart ? here() : `sitting/open?on=${s}`, A[apart ? S.on : s]?.sent ? icon('voyage') : wait, away[apart ? S.on : s], !!apart) : ''}${item('out:New Voyage', icon('plus'), 'New Voyage')}
  ${today() ? '' : `<li role="none" data-rail-label aria-hidden="true">Crew</li>${['first-mate', 'navigator', 'carpenter', 'surveyor', 'bosun', ...(rules() ? ['lookout'] : [])].map(c => item('out:Conversation', face(c), names[c])).join('')}`}
  </ul><div data-ship-tools><button type="button" data-go="out:Below Deck">${icon('deck')}Below Deck</button></div></nav>`
}
function frame() {
  const nav = rail(), title = S.screen === 'sitting' && away[S.on] || voyage
  const crumb = ['home', 'ship'].includes(S.screen) ? `<span class="current">${titles[S.screen]}</span>` : `<button type="button" data-crumb data-go="${S.screen === 'overview' ? here() : title !== voyage ? 'out:Overview' : S.onNow}">${title}</button><span data-crumb-gap aria-hidden="true">/</span><span class="current">${titles[S.screen] === 'Voyage' ? 'Overview' : titles[S.screen]}</span>`
  return `<header><button type="button" data-act="rail" data-rail-toggle aria-label="Sidebar" aria-controls="rail" aria-expanded="${innerWidth >= 1024 ? !S.railOff : !!S.rail}" aria-keyshortcuts="Meta+Backslash">${icon('sidebar')}</button>
  <button type="button" class="ship" data-go="${S.homeTo}"><span class="mark"><img alt="" width="22" src="${art}emblem-dark.svg"><img alt="" width="22" src="${art}emblem-light.svg"></span><span>${ship}</span></button><span aria-hidden="true">/</span>${crumb}</header>
  <div class="shell">${nav}<main tabindex="-1"><section class="g2r" data-journal data-screen="${S.screen}">${views[S.screen]()}</section></main>${S.rail ? '<div data-scrim data-act="rail"></div>' : ''}<p class="landed" role="status"></p></div>
  <div class="tip" aria-hidden="true" hidden></div><dialog class="picture"></dialog>`
}

// What the crew's side does next, which the owner can't press.
function next() {
  if (S.later) return { 'home/start': 'home/sent', 'home/sent': 'home/question', 'home/question': waiting().at(-1)?.go, 'quiz/done': 'home/plan', 'overview/none': 'home/plan', 'overview/asked': 'home/plan', 'sitting/recorded': after(), 'overview/approved': 'overview/work', 'home/replan': 'overview/newplan', 'overview/replan': 'overview/newplan', 'home/newplan': waiting().at(-1)?.go, 'overview/newplan': waiting().at(-1)?.go }[S.screen + '/' + S.status]
  const at = S.screen + '/' + S.status, plan = `plan=${S.plan}`, cur = stepOf(S.on), last = ['whole', 'returned'].includes(S.on) || S.plan === 3
  if (S.screen !== 'ship' && ['held', 'unknown', 'resend'].includes(S.status)) return here('recorded')
  if (['change', 'rule', 'renew'].includes(S.on) && at === 'sitting/recorded') return after()
  if (S.status === 'replan') return 'overview/newplan'
  if (S.status === 'newplan') return waiting().at(-1)?.go || ''
  if (S.on === 'renew') return ''
  const renewedPlan = S.plan === S.change?.next
  if (at === 'ship/open' && rules()) return 'ship/found'
  if (at === 'review/open' && S.on === 'unchecked') return ''
  if (inGarden() && ['review/open', 'ship/changed', 'overview/asked'].includes(at)) return ''
  if (inGarden() && !renewedPlan && cur === 'send' && at === 'overview/work') return 'overview/fixing'
  if (at === 'overview/fixing') return inGarden() ? 'home/step?on=send' : ''
  if (['clear', 'cited'].includes(S.on) || (S.status === 'stepnext' && S.plan > 3 && !renewedPlan) || (S.status === 'paused' && !S.plan)) return ''
  if (at === 'sitting/recorded') return S.on === 'who' ? 'home/plan?plan=1' : S.on === 'columns' ? 'home/start' : pair.includes(S.on) ? after() : A[S.on]?.choice === 'back' ? 'home/plan?plan=2' : `overview/approved?${plan}`
  if (at === 'sitting/open' && S.on === 'plan1') return here('newer')
  if (S.screen === 'review' && settled.includes(S.status)) return after()
  if (at === 'review/open') return last || twin[S.on] || A[S.on]?.again ? '' : here('newer')
  if (S.status === 'two' && stillTwo() === 1) return waiting()[0].go
  if (S.status === 'sentback') return last ? '' : `home/step?on=returned&from=${S.on}&${plan}`
  // The next step is asked about in turn. After the last one, nothing is asked again.
  const following = steps()[steps().findIndex(p => p.id === cur) + 1]?.id
  if (S.status === 'stepnext') return cur === 'setting' ? `overview/work?on=send&${plan}` : S.plan === 3 || !following ? '' : `home/step?on=${following}&${plan}`
  const ask = `home/step?on=${cur || 'send'}&${plan}`
  return { 'home/start': 'home/sent', 'home/sent': 'home/question', 'home/question': waiting().at(-1)?.go, 'quiz/done': 'home/plan?plan=1', 'ship/changed': 'home/cited', 'home/work': ask, 'overview/none': 'home/plan?plan=1', 'overview/asked': 'home/plan?plan=2', 'overview/approved': `overview/work?on=setting&${plan}`, 'overview/work': ask, 'overview/stepfailed': `overview/reassigned?${plan}`, 'overview/reassigned': `home/step?on=send&${plan}` }[at]
}
const stepNames = () => Object.fromEntries(plans[2].map(p => [p.id, p.title]))
function bar() {
  if (S.bar === '0') return ''
  const each = (options, value) => Object.entries(options).map(([v, w]) => typeof w === 'object' ? `<optgroup label="${v}">${each(w, value)}</optgroup>` : `<option value="${v}" ${v === value ? 'selected' : ''}>${w}</option>`).join('')
  const pick = (id, label, options, value) => `<label>${label}<select id="${id}">${each(options, value)}</select></label>`, group = groupOf(S.on)
  const to = next(), second = straight(), only = (from, list) => second ? Object.fromEntries(list.map(k => [k, from[k]])) : from
  const about = S.later ? { sitting: { plan2: 'Plan', renew: 'Answer changed', ...(othersOpen() && { others: 'Another Voyage' }) }, ...(S.status === 'work' && { home: stepNames(), overview: stepNames() }), quiz: Object.fromEntries(Object.keys(quiz).map(on => [on, quiz[on].title])), ship: Object.fromEntries(Object.keys(decided).map(on => [on, decided[on].text])) }[S.screen] : second && S.screen !== 'ship' ? { sitting: { plan2: 'Plan', renew: 'Choice changed', rule: 'Rule must change' }, review: gardenResults, quiz: Object.fromEntries(path.map(on => [on, subjects.quiz[on]])) }[S.screen] : S.screen === 'review' ? groups : subjects[S.screen]
  return `<strong>Design · Sample data</strong>${rules() ? '<span class="group">Decisions aren’t built</span>' : ''}${pick('bar-ship', 'Ship', { studio: 'Studio Bookings', garden: 'Garden Club' }, S.ship)}${S.crew === 'planned' ? pick('bar-later', 'Goal', laterGoals, S.later) : ''}${pick('bar-screen', 'Screen', only(titles, Object.keys(drawnStates())), S.screen)}${pick('bar-status', 'State', only(statuses[S.screen], drawnStates()[S.screen]), S.status)}${S.later && about ? pick('bar-on', { quiz: 'Question', ship: 'Decision', sitting: 'Decision' }[S.screen] || 'Step under way', about, S.on) : subjects[S.screen] && !S.later ? pick('bar-on', { review: 'Result', quiz: 'Question', ship: 'Decision' }[S.screen] || 'Decision', about, S.on) : second ? '' : pick('bar-plan', 'Plan', { 1: '3 steps', 2: '4 steps', 3: '9 steps', ...(S.plan > 3 ? { [S.plan]: 'Changed on the way' } : {}) }, String(S.plan))}${group ? `<span class="group">${rules() && group.startsWith('Approved') ? 'Ask approved, rules proposed' : group}</span>` : ''}${pick('bar-crew', 'Shows', { planned: 'Planned, not available', older: 'Engine without rules', today: 'Today' }, S.crew)}${pick('bar-theme', 'Theme', { midnight: 'Midnight', fieldnotes: 'Fieldnotes' }, S.theme)}${pick('bar-scale', 'Size', { 1: '1', 1.5: '1.5', 2: '2' }, S.scale)}${to ? `<button type="button" id="bar-next" data-go="${e(to)}">Time passes</button>` : ''}<output>${S.note || ''}</output>`
}
const $ = q => document.querySelector(q)
// What the Engine has recorded. An accepted second result settles the step that was sent back.
function keep(on, sent) {
  // Asked again after a newer answer, the question starts with nothing chosen.
  if (on === 'others' && !sent && A.others.sent && othersAsk()) A.others = {}
  A[on].sent = sent; A[on].at = sent && subjects.review[on] ? answered(on) : ''
  if (on === 'rule' && sent && A.rule.choice === 'always' && !D.length?.text) D.length = { text: decided.length.text.replace(decided.length.value, story.to), value: story.to, was: decided.length.text }
  if (on === 'renew' && S.change) {
    S.change.approved = sent && A.renew.choice === 'accept'
    // A step that had finished is done again for the new plan, so its old answer isn't counted.
    if (S.change.approved) for (const on of ['send', 'send2', 'setting', 'unchecked']) if (A[on] && !yes(on) && S.change.hold.includes(stepOf(on)) && !A[on].again) A[on] = { again: true, kept: A[on].sent ? '' : A[on].words }
    // The words on this screen were written before the choice went back.
    if (sent && A.renew.choice === 'drop' && !S.change.dropped) { const now = renewSpec(), to = renewed(); S.change.dropped = true; S.change.said = { now, to, lead: changedWords() }; trackBack(); Q = S.change.was; oldReasons() }
  }
  if (on === 'others' && sent && S.later) othersKeep(A.others.choice)
  if (on === 'returned') A[S.from].fixed = sent && A[on].choice === 'accept'
}
function draw() {
  if (['sitting', 'review'].includes(S.screen) && A[S.on] && ['recorded', 'open'].includes(S.status)) keep(S.on, S.status === 'recorded')
  track()
  const place = S.screen + S.on, top = S.place === place && $('main')?.scrollTop || 0
  if (S.place !== place) { S.detail = false; S.pics = 'now'; S.checked = false }
  S.place = place
  document.documentElement.dataset.theme = S.theme
  const host = $('main-host'), small = innerWidth < 1024
  if (!small) S.rail = false
  host.style.setProperty('--scale', S.scale)
  host.toggleAttribute('data-rail-open', !!S.rail)
  host.toggleAttribute('data-rail-off', !!S.railOff)
  host.innerHTML = frame()
  $('#bar').innerHTML = bar(); $('#bar').hidden = S.bar === '0'
  // The page is out of reach while the rail covers it.
  $('main').inert = !!S.rail
  $('main').scrollTop = top
  $('.landed').textContent = S.landed ? spec(S.landed).title + ' Recorded.' : ''
  const first = $('nav [aria-current]') || $('nav .nav')
  if (first) first.tabIndex = 0
  const focus = S.focus; S.focus = ''
  if (focus) $(focus)?.focus({ preventScroll: focus === 'h1' })
  if (focus === 'h1') $('main').scrollTop = 0
  seen()
}
// Whether the chosen answer, or the words standing in for one, can be seen above the fixed foot.
function visible(el) {
  if (!el) return false
  const r = el.getBoundingClientRect(), m = $('main').getBoundingClientRect(), f = $('.foot')?.getBoundingClientRect()
  return r.top >= m.top && r.bottom <= Math.min(m.bottom, innerHeight, f ? f.top : Infinity)
}
const chosen = () => $('.options input:checked') || (A[S.on]?.words?.trim() ? $('#words') : null)
function seen() {
  const jump = $('[data-act=jump]')
  if (jump) jump.hidden = [...document.querySelectorAll('.options input')].some(visible)
}
function refoot() {
  const at = document.activeElement?.dataset?.act
  $('.foot').outerHTML = foot(spec(S.on)); if (at) $(`[data-act=${at}]`)?.focus(); seen()
}

// A name the rail cuts off shows in full while its row is hovered or focused. Escape puts it away.
function tip(row) {
  const box = $('.tip'), name = row?.querySelector(':scope > span:not([role]):not([data-row]), :scope > [data-row] > span:not([role])')
  box.hidden = !name || name.scrollWidth <= name.clientWidth
  if (box.hidden) return
  const at = (row.querySelector(':scope > [data-row]') || row).getBoundingClientRect()
  box.textContent = name.textContent; box.dataset.go = row.dataset.go
  Object.assign(box.style, { left: name.getBoundingClientRect().left + 'px', top: at.top + 3 + 'px', height: at.height - 6 + 'px' })
}
const tipFor = event => { const el = event.target; if (el.closest?.('.tip')) return; const row = el.closest?.('nav .nav'); if (row || !document.activeElement?.matches('nav .nav')) tip(row) }
document.addEventListener('mouseover', tipFor)
document.addEventListener('focusin', event => tip(event.target.closest('nav .nav')))

// Pressing

function record() {
  const q = spec(S.on), a = A[S.on], o = q.options.find(x => x.id === a.choice)
  if (missing(q, a)) {
    $('#missing').textContent = missing(q, a).trim() || (q.result || q.plan ? `Choose ${q.options.map(o => o.title).join(' or ')}.` : 'Choose an answer or write one.')
    const at = !a.choice ? $('.options input') : o?.step && !a.step ? $('.which input') : $('#words')
    if (at.id === 'words') at.setAttribute('aria-invalid', 'true')
    at.scrollIntoView({ block: 'center' }); return at.focus({ preventScroll: true })
  }
  if (S.status === 'offline') return move(here('held'), '#said')
  const on = S.on, from = S.from
  a.flying = true
  move(here('recording'), '')
  setTimeout(() => {
    if (A[on] !== a || !a.flying) return
    a.flying = false
    if (S.on !== on || S.status !== 'recording') return S.from === from ? land(on) : 0
    keep(on, true)
    const another = pair.includes(on) && stillOpen()[0]
    another ? move(`sitting/open?on=${another}&plan=${S.plan}`, '.options input') : move(here('recorded'), '#said')
  }, 700)
}
// An answer that finishes while the owner is on something else gets a short notice. Their place and words stay.
function land(on) {
  const el = document.activeElement, caret = el.id === 'words' && [el.selectionStart, el.selectionEnd]
  keep(on, true); S.landed = on
  S.focus = caret ? '#words' : el.name === 'answer' ? `.options [value=${el.value}]` : el.dataset?.go ? `[data-go="${el.dataset.go}"]` : ''
  draw()
  if (caret) $('#words').setSelectionRange(...caret)
}
const reset = () => { A = {}; Q = {}; D = {}; W = {}; L = {}; S.reasoning = ''; S.doc = S.ruling = S.find = S.goal = S.change = S.editing = undefined; S.homeTo = S.onNow = '' }
function press(name) {
  if (name === 'rail') {
    if (innerWidth >= 1024) { S.railOff = !S.railOff; S.focus = '[data-rail-toggle]'; return draw() }
    S.rail = !S.rail; S.focus = S.rail ? 'nav [tabindex="0"]' : '[data-rail-toggle]'; return draw()
  }
  if (planning.act[name]) return planning.act[name]()
  if (name === 'retry') return move(subjects[S.screen] ? here('open') : S.screen + '/work')
  if (name === 'all') { const n = 4; S.showAll = true; S.focus = `.needs li:nth-child(${n + 1}) button`; return draw() }
  if (name === 'goal') {
    const text = (S.goalDraft || '').trim()
    if (!text) return $('#goal').focus()
    if (S.status === 'offline') return
    S.goal = text; S.goalDraft = ''; return move('home/sent', '#sent-title')
  }
  if (name === 'record') return record()
  if (name === 'jump') { const to = $('.options input:checked') || $('.options input'); to.scrollIntoView({ block: 'center' }); return to.focus({ preventScroll: true }) }
  if (name === 'check') { S.checked = true; S.focus = '[data-act=check]'; return draw() }
  if (name === 'use') {
    const a = A[S.on]; a.words = [a.words, a.kept || A.plan1.words].filter(Boolean).join('\n')
    if (a.kept) a.kept = ''; else A.plan1.used = true
    S.focus = '#words'; return draw()
  }
  if (name === 'again') { A[S.on] = { from: A[S.on].from, kept: A[S.on].words, again: true }; return move(here('open')) }
}
document.addEventListener('click', event => {
  const pic = $('dialog.picture')
  if (event.target === pic || event.target.closest('[data-close]')) return pic.close()
  const t = event.target.closest('[data-go], [data-act], [data-pics], [data-picture], summary')
  if (!t) return
  const { go, act: name, pics, picture } = t.dataset
  if (t.matches('[data-older]')) return
  if (t.matches('summary')) { S[t.dataset.list === undefined ? 'detail' : 'listed'] = !t.parentElement.open; return }
  if (go?.startsWith('out:')) { S.note = go.slice(4) + ' isn’t part of this design.'; const o = $('#bar output'); if (o) o.textContent = S.note; return }
  if (go === 'home/start' && S.status !== 'recorded') reset()
  if (go) return move(go)
  if (name) return press(name)
  if (pics) { S.pics = pics; S.focus = `[data-pics=${pics}]`; return draw() }
  if (picture) {
    const { svg, title } = S.art[picture]
    pic.innerHTML = `<button type="button" data-close aria-label="Close">${icon('close')}</button>${svg.replace(/glass-\d+/g, 'glass-open')}<p id="picture-name">${title}</p>`
    pic.setAttribute('aria-labelledby', 'picture-name'); pic.showModal()
  }
})
document.addEventListener('submit', event => event.preventDefault())
document.addEventListener('input', event => {
  const { id, value } = event.target
  if (id === 'goal') S.goalDraft = value
  if (id === 'words' && S.screen !== 'quiz') { A[S.on].words = value; event.target.removeAttribute('aria-invalid'); refoot() }
})
document.addEventListener('change', event => {
  const { id, name, value } = event.target
  if (name === 'answer') { const a = A[S.on]; a.choice = value; S.focus = `.options [value=${value}]`; return draw() }
  if (name === 'step') { A[S.on].step = value; S.focus = `.which [value=${value}]`; return draw() }
  if (!id.startsWith('bar-')) return
  if (id === 'bar-screen') { reset(); return move(value + '/' + Object.keys(statuses[value])[0], '') }
  if (id === 'bar-status') return move(here(value), '')
  if (id === 'bar-on' && S.later && ['home', 'overview'].includes(S.screen)) return move(`${S.screen}/work?on=${value}&plan=${S.plan}`, '')
  if (id === 'bar-on') { reset(); return move(`${S.screen}/${S.status}?on=${value}&plan=${S.plan}`, '') }
  if (id === 'bar-plan') return move(`${S.screen}/${S.status}?on=${S.on}&plan=${value}`, '')
  const to = here()
  S[id.slice(4)] = value
  if (['bar-crew', 'bar-ship', 'bar-later'].includes(id)) reset()
  move(to, '#' + id)
})
document.addEventListener('scroll', event => event.target.matches?.('main') && seen(), true)
document.addEventListener('keydown', event => {
  const t = event.target, dialog = !!$('dialog[open]')
  if (event.metaKey && event.key === '\\' && !dialog) { event.preventDefault(); return press('rail') }
  if (event.metaKey && event.shiftKey && event.key.toLowerCase() === 'd') {
    event.preventDefault()
    if (dialog || S.rail) return
    const list = S.screen === 'home' ? waiting() : []
    if (S.screen === 'overview') return ($('.needs button') || $('#calm'))?.focus()
    if (list.length) { const first = list.find(n => n.go.startsWith('sitting')) || list[0]; return move(first.go, first.go.startsWith('sitting') ? '.options input' : 'h1') }
    const to = $('.options:not(:disabled) input:checked, .options:not(:disabled) input') || $('#calm') || $('#said')
    to?.scrollIntoView({ block: 'center' }); return to?.focus({ preventScroll: true })
  }
  if (event.metaKey && event.key === 'Enter') {
    event.preventDefault()
    if (dialog || S.rail || event.repeat) return
    if (t.id === 'goal') return press('goal')
    const step = $('.foot :is([data-act=next], [data-act=meant], [data-act=decide])')
    if (step) return press(step.dataset.act)
    if (!t.closest('.answer, .foot') || !$('[data-act=record]')) return
    // The owner must be able to see what is about to be recorded. If it is out of view, this press only shows it.
    const at = chosen()
    if (at && !visible(at)) { at.scrollIntoView({ block: 'center' }); $('#missing').textContent = 'Check your answer, then press ⌘↵ again.'; return seen() }
    return record()
  }
  if (event.key === 'Escape' && !$('.tip').hidden) return tip()
  if (event.key === 'Escape' && S.rail) return press('rail')
  if (t.id === 'goal' && event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); return press('goal') }
  const group = t.closest('[role=radiogroup], [role=tree]')
  if (group && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault()
    const all = [...group.querySelectorAll('[role=radio], [role=treeitem]')]
    const to = all[(all.indexOf(t) + (/Down|Right/.test(event.key) ? 1 : -1) + all.length) % all.length]
    if (group.matches('[role=radiogroup]')) return to.click()
    all.forEach(i => { i.tabIndex = i === to ? 0 : -1 }); to.focus()
  }
  if ((event.key === 'Enter' || event.key === ' ') && t.matches('[role=treeitem]')) { event.preventDefault(); t.click() }
})
addEventListener('popstate', () => { S.rail = false; read(); draw() })
addEventListener('resize', () => { if ((S.rail && innerWidth >= 1024) || (S.phone !== undefined && S.phone !== innerWidth < 768 && $('.decisions'))) draw(); else seen() })
read(); draw()
