// The owner closes a Voyage they accepted everything in, and opens a closed one again (desktop/voyage-close.cjs).
// What stays open is named before the press. Every word is escaped.
import { escape as e, unmarked, worded } from '../design/ui'
import { person } from './person'
import { when } from './when'

type Who = { level: string | null; by?: string; agent?: boolean; at?: string; outside?: boolean }
type Work = { title: string; hand?: { state: string } }
type Of = { voyage: { status: string; through?: number }; closed?: Who; asksOwner?: true; steps: (Work & { accepted?: true })[]; dropped?: Work[]
  followUps?: { what: string; state: string; urgent?: true; unknown?: true }[] }

export const isClosed = (v: { voyage: { status: string } }) => ['done', 'archived'].includes(v.voyage.status)
const button = (v: Of, action: 'close' | 'reopen', words: string) =>
  `<button type="button"${action === 'close' ? ' class="primary"' : ''} data-quiz-press="${action}" data-quiz-on="${v.voyage.through}">${words}</button>`
const quoted = (title: string) => `“${worded(unmarked(title))}”`

// What closing leaves as it is: follow-ups nobody has settled, and accepted work on its way into the project.
function stays(v: Of): string {
  const open = (v.followUps ?? []).filter(f => f.state === 'open'), coming = [...v.steps, ...v.dropped ?? []].filter(s => s.hand?.state === 'coming')
  const rows = [...open.map(f => `Follow-up: ${worded(f.what)}${f.urgent ? ' <strong>This one can’t wait.</strong>' : f.unknown ? ' Nobody knows yet what happens if it’s left.' : ''}`),
    ...coming.map(s => `${quoted(s.title)} still goes into the project.`)]
  return rows.length ? `<div data-closing-stays><p>Still open after you close it:</p><ul>${rows.map(r => `<li>${r}</li>`).join('')}</ul></div>` : ''
}
function closedBy(v: Of): string {
  const c = v.closed, at = c?.at ? ` · <time>${e(when(c.at))}</time>` : ''
  return !c ? `This Voyage is closed` : c.outside ? `This Voyage was closed under your name, not here${at}`
    : `${c.agent || c.by !== 'owner' ? e(person(c.by ?? '')) : 'You'} closed this Voyage${at}`
}

/** The foot of the card that says everything is accepted, or of a closed Voyage's own line. Nothing where neither can be pressed. */
export function closingHTML(v: Of): string {
  if (!Number.isSafeInteger(v.voyage.through)) return ''
  if (!isClosed(v)) return !v.asksOwner && v.steps.length && v.steps.every(s => s.accepted) ? stays(v) + button(v, 'close', 'Close the Voyage') : ''
  const left = v.steps.some(s => !s.accepted) ? '<p data-closing-by>Once it’s open, the crew can go on with what you approved.</p>' : ''
  return `<p data-closing-by>${closedBy(v)}</p>${left}${button(v, 'reopen', 'Open it again')}`
}

/** Why a press on either changed nothing, as far as anyone knows. */
export const closingFailed = (action: string, why: unknown) => {
  const did = action === 'close' ? 'closed' : 'opened again'
  return why === 'offline' ? 'Marlotte can’t reach its Engine. Try again once it’s back.'
    : why === 'asks' ? 'A question here still waits for you.'
    : why === 'changed' ? 'Something in this Voyage changed since. Look at it again first.'
    : why === 'unknown' ? `Marlotte didn’t hear whether the Voyage was ${did}. Press again to find out. It won’t be done twice.`
    : why === 'unread' ? 'Marlotte couldn’t read the whole Voyage, so nothing changed. Try again.' : `The Voyage wasn’t ${did}. Try again.`
}
