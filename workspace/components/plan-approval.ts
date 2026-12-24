// The owner's word on a Voyage's plan, in the plan itself: Approve, or what to change in their own words.
// Drawn from what the host holds (desktop/quiz.cjs and plan-approval.cjs); every word is escaped.
import { escape as e } from '../design/ui'

export type PlanStep = { id: string; title: string; outcome?: string; role?: string; requires?: string[]; needs?: string[] }
type Told = 'unknown' | 'no' | 'sending' | 'waiting' | 'asking' | 'held' | 'sent' | 'changed' | 'late' | 'not-sent' | 'unsure' | 'unproved'
// `asked` while the journal has the question open. `open` names it while it can be answered, which is only ever about the
// plan as it is. `from` is the plan answered last, when this one differs. `same` is false once the plan has changed since
// the one asked about. `kept` is an answer to this question the journal never got. `revised` is a change to a plan already approved. `missed` is an answer to a plan that had just been replaced. `told` and `unsent` are as the quiz's.
export type Approval = { covers: string[]; asked?: true; open?: string; refused?: true; kept?: { choice?: string; words?: string }; missed?: true; same?: true; from?: PlanStep[]; revised?: true; told?: Told; unsent?: true
  answer?: { choice?: string; words?: string; state: 'waiting' | 'recorded'; at?: string; told?: string } }
// What the page adds: the plan as it was last on show here when it differs from this one, whether Ask for changes is
// open, and what to say above the buttons. `from` is that earlier one, once what changed has been opened.
export type ApprovalPlace = { seen?: PlanStep[]; from?: PlanStep[]; changing?: boolean; said?: string }

export const planAsks = (a?: Approval) => !!a?.open
// Whether it waits on the owner at all: for an answer, or to reach First mate.
export const planWaits = (a?: Approval) => planAsks(a) || !!a?.unsent

const work = (s: PlanStep) => JSON.stringify([s.title, s.outcome ?? '', s.role ?? ''])
export const samePlan = (a: PlanStep[], b: PlanStep[]) => a.length === b.length && a.every((s, i) => s.id === b[i].id && work(s) === work(b[i]))
function changes(from: PlanStep[], to: PlanStep[]): string[] {
  const was = new Map(from.map(s => [s.id, s])), row = (what: string, s: PlanStep, more = '') => `<li><strong>${what}</strong> ${e(s.title)}${more}</li>`
  const out = to.flatMap(s => {
    const old = was.get(s.id)
    return !old ? [row('New', s)] : work(old) === work(s) ? []
      : [row('Changed', s, old.title !== s.title ? `<small>Was: ${e(old.title)}</small>` : s.outcome && old.outcome !== s.outcome ? `<small>Now: ${e(s.outcome)}</small>` : '')]
  }).concat(from.filter(s => !to.some(t => t.id === s.id)).map(s => row('Dropped', s)))
  return out.length ? out : ['<li>The order of the steps</li>']
}

const reached = { unknown: 'Checking whether First mate has it…', no: 'First mate doesn’t have it yet.', changed: 'First mate doesn’t have it yet.', late: 'First mate doesn’t have it yet.', sending: 'Sending it to First mate…',
  waiting: 'First mate gets it when it finishes what it’s writing.', asking: 'First mate gets it once you answer its request.', held: 'First mate gets it with your next message.', sent: 'First mate has it.', 'not-sent': 'It wasn’t sent to First mate.', unsure: 'Marlotte can’t tell whether First mate has it. Sending again won’t repeat it.', unproved: 'Marlotte can’t tell if First mate got this.' }

export function approvalHTML(a: Approval | undefined, steps: PlanStep[], slug: string, place: ApprovalPlace = {}): string {
  if (!a || !steps.length) return ''
  const box = (body: string, open = '') => `<section data-approve${open} aria-label="Approval">${body}</section>`
  const said = a.answer, note = (text: string) => `<p class="journey-note" role="status">${text}</p>`
  if (said) {
    const yes = said.choice === 'Approve'
    const what = said.told ? `First mate recorded that you said to go ahead: “${e(said.told)}”` : yes ? a.same ? 'You approved this plan.' : 'You approved this plan. Its wording has changed since.' : 'You asked for changes.'
    return box(`<div><p>${said.state === 'waiting' ? yes ? 'You approved this plan. Not recorded yet.' : 'You asked for changes. Not recorded yet.' : what}</p>
      ${!yes && said.words ? `<p data-approve-words>${e(said.words)}</p>` : ''}${a.told ? note(reached[a.told]) : ''}</div>
      ${!a.unsent && a.told !== 'unproved' ? '' : a.told === 'held' ? '<button type="button" class="primary" data-quiz-talk>Continue with First mate</button>' : `<button type="button"${a.unsent ? ' class="primary"' : ''} data-quiz-press="tell" data-quiz-on="${e(slug)}" data-quiz-tell>Send</button>`}`)
  }
  if (!a.open) return a.asked ? box('<p>First mate is still changing this plan. You can approve it once it’s done.</p>') : ''
  const missed = a.missed ? 'First mate changed the plan as you answered, so nothing was approved.' : a.refused ? 'Your answer wasn’t recorded. Try again.' : ''
  if (a.kept && !place.changing) return box(`<div><p id="approve-title" tabindex="-1">${a.kept.choice === 'Approve' ? 'You approved this plan, but it wasn’t sent.' : 'You asked for changes, but it wasn’t sent.'}</p>
      ${a.kept.words ? `<p data-approve-words>${e(a.kept.words)}</p>` : ''}</div>
    <div data-approve-foot><button type="button" class="primary" data-quiz-press="tell" data-quiz-on="${e(slug)}" data-quiz-tell>Send</button>${a.kept.choice === 'Approve' ? '<button type="button" data-approve-change>Ask for changes</button>' : `<button type="button" data-quiz-press="approve" data-quiz-on="${e(a.open)}" data-approve-yes>Approve instead</button>`}</div>`, ' data-open')
  // Nothing can be approved unseen: what changed is opened first.
  if (place.seen) return box(`<p id="approve-title">${missed || 'First mate changed this plan since you last looked.'}</p><button type="button" class="primary" data-approve-see>See what changed</button>`, ' data-open')
  const from = a.from ?? place.from, id = 'approve-words-' + e(slug)
  return box(`<div><p id="approve-title" tabindex="-1"><strong>${a.revised ? 'Approve these changes?' : 'Approve this plan?'}</strong></p>
      ${from ? `${a.revised ? '' : '<p class="journey-note">What changed:</p>'}<ul data-approve-changes>${changes(from, steps).join('')}</ul>` : ''}${missed ? note(missed) : ''}
      <p class="journey-note">${a.revised ? 'The other steps carry on.' : 'First mate starts once you approve.'}</p></div>
    ${place.changing ? `<form data-approve-form><label for="${id}">What should change?</label><textarea id="${id}" rows="2" data-draft></textarea></form>` : ''}
    <p data-approve-said role="status">${e(place.said ?? '')}</p>
    <div data-approve-foot>${place.changing
      ? `<button type="button" class="primary" data-quiz-press="change" data-quiz-on="${e(a.open)}" data-approve-send>Send to First mate</button><button type="button" data-approve-cancel>Cancel</button>`
      : `<button type="button" class="primary" data-quiz-press="approve" data-quiz-on="${e(a.open)}" data-approve-yes>Approve</button><button type="button" data-approve-change>Ask for changes</button>`}</div>`, ' data-open')
}
