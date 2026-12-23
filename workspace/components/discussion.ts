import { escape as e } from '../design/ui'

// Explain, Discuss, Clarify and Dismiss on something that asks the owner, where it appears
// (docs/crew/inline-discussion.md). The host builds each Subject from records it read and
// validated. A Voyage decision and a handback are the first subjects.
//
// Explain shows the record in place. Discuss and Clarify open First mate's conversation about the
// item, ready to write in; nothing is sent until the owner sends it there. Where there is no such
// conversation they aren't shown (`data-mate-talk`). Only the item's own form submits anything.
export type Subject = {
  // The Voyage it belongs to. Local state is kept per Voyage and item.
  voyage: string
  // The item's identity, the same across its revisions: `decision-<entry>`, `handback-<assignment>`.
  key: string
  // The exact revision shown. Any change to what the owner is asked makes a new one.
  revision: string
  // What First mate is told the words are about.
  about: { kind: 'Decision' | 'Result'; id: string; name: string }
  // What the record holds about why and with what effect, each part already escaped HTML.
  explains: { label: string; html: string }[]
  // What to ask when the record holds no reasoning.
  missing?: string
  // Clarify's request, for the owner to send or change.
  clarify: string
}

// The owner's local state for these controls: the item whose Explain is open, and what they
// dismissed at which revision. Kept in this view.
export type Talk = { open?: string; dismissed: Map<string, string> }

export const itemOf = (s: Subject) => JSON.stringify([s.voyage, s.key])

// Dismissed only at the revision shown. A new revision returns to attention, said once.
export function talkState(t: Talk | undefined, s: Subject) {
  const at = t?.dismissed.get(itemOf(s))
  return { collapsed: at === s.revision, returned: at !== undefined && at !== s.revision }
}

// Whether the owner has its Explain open.
export const begun = (t: Talk | undefined, s: Subject) => t?.open === itemOf(s)

// The four actions, after the item's own Open. Each names the item it acts on. Dismiss is only for one that still waits.
export function talkActions(s: Subject, t: Talk | undefined, describedBy: string, waits = true): string {
  const k = e(s.key), shown = begun(t, s)
  const press = (act: string, name: string, more = '') => `<button type="button" id="talk-${act}-${k}" data-talk="${act}" data-talk-key="${k}"${more} aria-describedby="${e(describedBy)}">${name}</button>`
  return `<div data-talk-actions>${press('explain', 'Explain', ` aria-expanded="${shown}"${shown ? ` aria-controls="talk-panel-${k}"` : ''}`)}${press('discuss', 'Discuss', ' data-ask-mate')}${press('clarify', 'Clarify', ' data-ask-mate')}${waits ? press('dismiss', 'Dismiss') : ''}</div>`
}

// A dismissed item keeps its row, its count and its Open. Reopen undoes it.
export function talkCollapsed(s: Subject, describedBy: string): string {
  const k = e(s.key)
  return `<div data-talk-actions><button type="button" id="talk-reopen-${k}" data-talk="reopen" data-talk-key="${k}" aria-describedby="${e(describedBy)}">Reopen</button></div>`
}

// The open Explain, under the actions, without the parts by label that the host already shows
// beside it. Closing it returns focus to its action.
export function talkPanel(s: Subject, t: Talk | undefined, seen: string[] = []): string {
  if (!begun(t, s)) return ''
  const k = e(s.key), explains = s.explains.filter(x => !seen.includes(x.label))
  return `<section id="talk-panel-${k}" data-talk-panel aria-labelledby="talk-title-${k}">
    <h3 id="talk-title-${k}" tabindex="-1">What the record says</h3>${explains.length ? '<dl>' + explains.map(x => `<dt>${e(x.label)}</dt><dd>${x.html}</dd>`).join('') + '</dl>' : ''}
    ${s.missing === undefined ? '' : `<p data-talk-missing>No reasoning was recorded.</p><button type="button" id="talk-ask-${k}" data-talk="ask" data-talk-key="${k}" data-ask-mate>Ask First mate why</button>`}
    <button type="button" id="talk-close-${k}" data-talk="close" data-talk-key="${k}">Close</button>
  </section>`
}
