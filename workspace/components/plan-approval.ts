// The owner's word on a Voyage's plan, in the plan itself: Approve, or what to change in their own words.
// Drawn from what the host holds (desktop/quiz.cjs and plan-approval.cjs); every word is escaped.
import { escape as e, icon, worded } from '../design/ui'
import { person } from './person'
import { lineChanges, type PlanLine } from './plan-lines'

export type PlanStep = { id: string; title: string; outcome?: string; role?: string; requires?: string[]; needs?: string[]; status?: string; hand?: { role: string; state: string }; lines?: PlanLine[] }
type Told = 'unknown' | 'no' | 'sending' | 'waiting' | 'asking' | 'held' | 'sent' | 'changed' | 'late' | 'not-sent' | 'unsure' | 'unproved'
// `said` is how many answers they gave to this Voyage's plans, and `words` what the last one said. `asked` while the journal has the question open. `open` names the plan they can answer, always the one in force.
// `anyway` names it too, after they asked for changes, as they can still approve it as it is.
// `from` is the plan they approved last, or else answered, when this one differs, and `revised` says they approved one.
// `first` is the step an approval sets going, `undecided` the quiz's questions still open, and `skipped` those they skipped.
// `begun` is any step that started without their word, and `redone` says that one they approved before was sent back, and `again` is any other that was started or has a result, and is done again. `kept` is an answer the journal never got. `missed` is an answer
// to a plan that had just been replaced, `unheard` when it asked for changes. `told` and `unsent` are as the quiz's.
export type Approval = { covers: string[]; said?: number; words?: string; asked?: true; open?: string; anyway?: string; refused?: true; kept?: { choice?: string; words?: string }; missed?: true; unheard?: true; from?: PlanStep[]; revised?: true; begun?: string[]; redone?: true; again?: string[]; first?: { n: number; title: string; role?: string }; undecided?: string[]; skipped?: { question: string; recommended?: string }[]; told?: Told; unsent?: true
  answer?: { choice?: string; words?: string; state: 'waiting' | 'recorded'; at?: string; entry?: string; by?: string } }
// What the page adds: the plan as it was last on show here when it differs from this one, whether Ask for changes is
// open, and what to say above the buttons. `from` is that earlier one, once what changed has been opened.
// Words for First mate it hasn't got or done: still in the message box, on their way there, not sent (how many), or
// stopped before they were done. Approve asks about them.
export type Unsent = 'typed' | 'waiting' | 'on' | { send: number; undone?: true }
export type ApprovalPlace = { seen?: PlanStep[]; from?: PlanStep[]; changing?: boolean; said?: string; written?: string; unsaid?: Unsent }

// The way to a plan that arrived above what the owner is reading.
export const PLAN_HERE = `<button type="button">${icon('send')}The plan is here</button>`

// Said when what was pressed is no longer what is there.
export const CHANGED = 'This changed. Look again.', UNAPPROVED = 'The plan changed first, so nothing was approved.'
export const planAsks = (a?: Approval) => !!a?.open
// Whether it waits on the owner at all: for an answer, or to reach First mate.
// Approved, and First mate has it: nothing is left to say in the plan, and Decided has it.
export const planSettled = (a?: Approval) => a?.answer?.choice === 'Approve' && a.answer.state === 'recorded' && a.told === 'sent' && !a.unsent && !a.open
// What the crew is on right now, only as their own sessions say it: being handed a step, or working on it.
export function onNow(steps: Array<Pick<PlanStep, 'title' | 'hand'>>): string {
  const on = (state: string) => steps.find(s => s.hand?.state === state), s = on('working') ?? on('giving')
  return s ? `${person(s.hand!.role)} is ${s.hand!.state === 'working' ? 'working on' : 'starting'} “${s.title}”` : ''
}
export const planWaits = (a?: Approval) => planAsks(a) || !!a?.unsent

const work = (s: PlanStep) => JSON.stringify([s.title, s.outcome ?? '', s.role ?? '', [...s.needs ?? []].sort()])
// Their order within a step says nothing.
const lined = (s: PlanStep) => (s.lines ?? []).map(l => JSON.stringify([l.list, l.what, l.then])).sort().join()
export const samePlan = (a: PlanStep[], b: PlanStep[]) => a.length === b.length && a.every((s, i) => s.id === b[i].id && work(s) === work(b[i]) && lined(s) === lined(b[i]))
// What a step waits for that isn't done, by number.
export function needsHTML(s: PlanStep & { status?: string }, all: readonly (PlanStep & { status?: string })[]): string {
  if (!['waiting', undefined].includes(s.status)) return ''
  const on = all.flatMap((x, n) => s.needs?.includes(x.id) && x.status !== 'done' ? [n + 1] : [])
  return on.length ? `After step${on.length > 1 ? 's' : ''} ${new Intl.ListFormat('en').format(on.map(String))}` : ''
}
// Who asked for changes. `by` is there when it was no press of the owner's in this app.
export const askedWords = (a: { by?: string }, more = '') => a.by ? `Changes${more} were asked for ${a.by === 'someone' ? 'under your name, not pressed here' : `by ${e(a.by)}`}.` : `You asked for changes${more}.`
const does = (role?: string) => role ? `${e(person(role))} does it.` : 'First mate decides who does it.'
function changes(from: PlanStep[], to: PlanStep[]): string[] {
  const was = new Map(from.map(s => [s.id, s])), row = (what: string, s: PlanStep, more = '') => `<li><strong>${what}</strong> ${worded(s.title)}${more}</li>`
  // What the one waits for and the other doesn't. One that waits for less starts sooner than they approved.
  const waits = (what: string, s: PlanStep, than: PlanStep, all: PlanStep[]) => (s.needs ?? []).filter(id => !than.needs?.includes(id)).flatMap(id => all.find(x => x.id === id) ?? []).map(x => `<small>${what} “${worded(x.title)}”</small>`).join('')
  const out = to.flatMap(s => {
    const old = was.get(s.id), needs = s.requires ?? s.needs ?? []
    // One that no longer waits for another starts sooner than they approved.
    const freed = (old?.needs ?? []).filter(id => !needs.includes(id)).map(id => to.find(t => t.id === id) ?? was.get(id)).filter(t => !!t)
    return !old ? [row('New', s)] : work(old) === work(s) && !freed.length ? []
      : [row('Changed', s, (old.title !== s.title ? `<small>Was: ${worded(old.title)}</small>` : '') +
        ((old.role ?? '') !== (s.role ?? '') ? `<small>${does(s.role)}</small>` : '') +
        ((old.outcome ?? '') !== (s.outcome ?? '') ? `<small>Done when: ${worded(s.outcome ?? 'not said')}</small><small>Was: ${worded(old.outcome ?? 'not said')}</small>` : '') + waits('Now waits for', s, old, to) + waits('No longer waits for', old, s, [...to, ...from]))]
  }).concat(from.filter(s => !to.some(t => t.id === s.id)).map(s => row('Dropped', s)), lineChanges(from, to))
  // Nothing they can read changed. It is said to be the order only where that is so.
  return out.length ? out : [from.some((s, i) => s.id !== to[i].id) ? '<li>The order of the steps</li>' : from.some((s, i) => lined(s) !== lined(to[i])) ? '<li>Which step a line belongs to</li>' : '<li>The order of what a step waits for</li>']
}

// What an approval is of, said with every press of it: how many steps and where they start, or what changed.
const quoted = (s: { title: string }) => `“${worded(s.title)}”`
const count = (steps: PlanStep[]) => `${steps.length} step${steps.length === 1 ? '' : 's'}`
export const planGist = (steps: PlanStep[]) => steps.length === 1 ? `1 step, ${quoted(steps[0])}` : `${count(steps)}, starting with ${quoted(steps[0])}`
const changedHTML = (from: PlanStep[], steps: PlanStep[], revised?: boolean) => `<p class="journey-note">${revised ? 'You approved an earlier version. This is what’s different:' : 'What changed:'}</p><ul data-approve-changes>${changes(from, steps).join('')}</ul>`
// What starts once it is approved. Later on, the step that is next.
function startsHTML(a: Approval, steps: PlanStep[], changed: boolean): string {
  const f = a.first, line = (words: string) => `<p data-approve-first>${words}</p>`
  if (a.begun || changed) return f ? line(`${changed ? '' : count(steps) + '. '}Next is step ${f.n}, ${quoted(f)}. ${does(f.role)}`) : changed ? '' : line(planGist(steps) + '.')
  if (!f) return line(planGist(steps) + '. Nothing starts until you approve.')
  const who = f.role ? e(person(f.role)) : ''
  return line(steps.length === 1 ? `${planGist(steps)}. ${who ? who + ' starts it' : 'It starts'} when you approve.` : `${count(steps)}. ${who ? `${who} starts step ${f.n}, ${quoted(f)},` : `Step ${f.n}, ${quoted(f)}, starts`} when you approve.`)
}

// Of changed steps that were worked on before, accepted or not.
const againWords = (titles: string[]) => `Once you approve, ${titles.map(t => `“${worded(t)}”`).join(', ')} will be done again.`

const reached = { unknown: 'Checking whether First mate has it.', no: 'First mate doesn’t have it yet.', changed: 'First mate doesn’t have it yet.', late: 'First mate doesn’t have it yet.', sending: 'Sending it to First mate.',
  waiting: 'First mate gets it when it finishes what it’s writing.', asking: 'First mate gets it once you answer its request.', held: 'First mate gets it with your next message.', sent: 'First mate has it.', 'not-sent': 'It wasn’t sent to First mate.', unsure: 'Marlotte can’t tell whether First mate has it.', unproved: 'Marlotte can’t tell if First mate got this. Send it to be sure. Getting it twice does no harm.' }

export function approvalHTML(a: Approval | undefined, steps: PlanStep[], slug: string, place: ApprovalPlace = {}, at = ''): string {
  if (!a || !steps.length || planSettled(a)) return ''
  const box = (body: string, open = '') => `<section data-approve${open} aria-label="Approval">${body}</section>`
  const key = 'approve-words-' + e(slug), id = at + key
  const form = (label: string) => `<form data-approve-form><label for="${id}">${label}</label><textarea id="${id}" rows="2" data-draft="${key}"></textarea></form>`
  // The plan as it was, where this one differs: the one they answered, or what they last had on show.
  const was = a.from ?? place.from ?? place.seen, gist = was ? `<div data-approve-more tabindex="0">${changedHTML(was, steps, a.revised)}</div>` : `<p data-approve-first>${planGist(steps)}.</p>`
  const said = a.answer, note = (text: string) => `<p class="journey-note" role="status">${text}</p>`
  if (said) {
    const yes = said.choice === 'Approve'
    const what = yes ? 'You approved this plan.' : askedWords(said)
    return box(`${a.anyway ? gist : ''}<div><p>${said.state === 'waiting' ? yes ? 'You approved this plan. Not recorded yet.' : 'You asked for changes. Not recorded yet.' : what}</p>
      ${!yes && said.words ? `<p data-approve-words>${e(said.words)}</p>` : ''}${yes ? '' : `<p class="journey-note">${steps.some(s => s.status === 'running' || ['working', 'giving'].includes(s.hand?.state ?? '')) ? 'Work that’s under way carries on. ' : ''}Nothing new starts until you approve.</p>`}${a.told ? note(reached[a.told]) : ''}</div>
      ${!a.unsent && a.told !== 'unproved' ? '' : a.told === 'held' ? '<button type="button" class="primary" data-quiz-talk>Continue with First mate</button>' : `<button type="button"${a.unsent ? ' class="primary"' : ''} data-quiz-press="tell" data-quiz-on="${e(slug)}" data-quiz-tell>Send</button>`}${a.anyway ? `<button type="button" data-quiz-press="approve" data-quiz-on="${e(a.anyway)}" data-approve-yes>Approve as it is</button>` : ''}
      ${place.changing ? `${form('What else should change?')}<p class="journey-note">You can send this when First mate shows you the next plan.</p>` : ''}
      ${place.said ? `<p data-approve-said role="status">${e(place.said)}</p>` : ''}`)
  }
  if (!a.open) return ''
  const missed = a.unheard ? 'The plan changed before your words were recorded. They’re still under Ask for changes.' : a.missed ? 'The plan changed as you answered, so nothing was approved.' : a.refused ? 'Your answer wasn’t recorded. Try again.' : ''
  // Shut away under Ask for changes, words they never sent would look sent.
  const written = place.written && !place.changing ? `<div data-kept-words><p>Not sent yet:</p><blockquote>${e(place.written)}</blockquote></div>` : ''
  if (a.kept && !place.changing) return box(`${gist}<div><p id="${at}approve-title" tabindex="-1">${a.kept.choice === 'Approve' ? 'You approved this plan, but it wasn’t sent.' : 'You asked for changes, but it wasn’t sent.'}</p>
      ${a.kept.words ? `<p data-approve-words>${e(a.kept.words)}</p>` : ''}</div>
    <div data-approve-foot><button type="button" class="primary" data-quiz-press="tell" data-quiz-on="${e(slug)}" data-quiz-tell>Send</button>${a.kept.choice === 'Approve' ? '<button type="button" data-approve-change>Ask for changes</button>' : `<button type="button" data-quiz-press="approve" data-quiz-on="${e(a.open)}" data-approve-yes>Approve instead</button>`}</div>`, ' data-open')
  // Nothing can be approved unseen: what changed is opened first.
  if (place.seen) return box(`${written && '<div>'}<p id="${at}approve-title">${missed || (place.said === CHANGED || place.said === UNAPPROVED ? place.said : 'This plan changed since you last looked.')}</p>${written && written + '</div>'}<button type="button" class="primary" data-approve-see>See what changed</button>`, ' data-open')
  if (place.unsaid) {
    const u = place.unsaid, n = typeof u === 'object' ? u.send : 0, undone = typeof u === 'object' && u.undone
    const says = u === 'typed' ? 'Your message hasn’t been sent.' : u === 'on' ? 'First mate is still working on your last message.' : undone ? 'What you asked for last isn’t done.' : 'First mate hasn’t read your last message yet.'
    const first = u === 'waiting' || u === 'on' ? 'See the message' : n > 2 ? `Send all ${n}` : n > 1 ? 'Send both' : undone ? 'Send it again' : 'Send it first'
    return box(`${was ? gist : ''}<div data-approve-says><p id="${at}approve-title" tabindex="-1" role="alert"><strong>${says}</strong></p>${was ? '' : gist}</div>
    <div data-approve-foot><button type="button" class="primary" data-approve-first-send>${first}</button><button type="button" data-quiz-press="approve" data-quiz-on="${e(a.open)}" data-approve-yes data-approve-anyway>Approve without it</button></div>`, ' data-open')
  }
  const from = a.from ?? place.from, changed = !!a.revised && !!from
  // Everything there is to know before the press, then the press. Both stay at the foot of the page (theme.css).
  const more = `${from ? changedHTML(from, steps, a.revised) : ''}${missed ? note(missed) : ''}
      ${a.begun ? `<p class="journey-note">Already started without your approval: ${a.begun.map(worded).join(', ')}.</p>` : a.revised && (a.again || !a.redone) ? `<p class="journey-note">${a.again ? againWords(a.again) : 'None of this has started.'}${from && steps.some(s => ['running', 'queued'].includes(s.status ?? '') && from.some(f => f.id === s.id && work(f) === work(s) && lined(f) === lined(s))) ? ' The other steps carry on.' : ''}</p>` : ''}
      ${a.undecided ? `<p data-approve-undecided>Still open: ${a.undecided.map(q => `“${worded(q)}”`).join(', ')} The plan was made without your answer${a.undecided.length > 1 ? 's' : ''}.</p>` : ''}
      ${a.skipped ? `<p data-approve-undecided>${a.skipped.map(q => `You skipped “${worded(q.question)}”${q.recommended ? ` First mate recommended “${worded(q.recommended)}”.` : ''}`).join(' ')}</p>` : ''}
      ${a.unsent ? `<p class="journey-note">First mate doesn’t have your last answer yet. <button type="button" data-quiz-press="tell" data-quiz-on="${e(slug)}" data-quiz-tell>Send</button></p>` : ''}${written}`.trim()
  return box(`${more ? `<div data-approve-more tabindex="0">${more}</div>` : ''}<div data-approve-says><p id="${at}approve-title" tabindex="-1"><strong>${changed ? 'Approve these changes?' : 'Approve this plan?'}</strong></p>
      ${startsHTML(a, steps, changed)}</div>
    ${place.changing ? form('What should change?') : ''}
    <p data-approve-said role="status">${e(place.said ?? '')}</p>
    <div data-approve-foot>${place.changing
      ? `<button type="button" class="primary" data-quiz-press="change" data-quiz-on="${e(a.open)}" data-approve-send>Send to First mate</button><button type="button" data-approve-cancel>Cancel</button>`
      : `<button type="button" class="primary" data-quiz-press="approve" data-quiz-on="${e(a.open)}" data-approve-yes>Approve</button><button type="button" data-approve-change>Ask for changes</button>`}</div>`, ' data-open')
}
