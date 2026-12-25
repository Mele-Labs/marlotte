import { escape as e, icon } from '../design/ui'

// Discuss and Dismiss on something that asks the owner, where it appears
// (docs/crew/inline-discussion.md). The host builds each Subject from records it read and
// validated. A Voyage decision and a handback are the first subjects.
//
// Discuss opens First mate's conversation about the item, ready to write in; nothing is sent until
// the owner sends it there. Where there is no such conversation it isn't shown (`data-ask-mate`).
// Only the item's own form submits anything.
export type Subject = {
  // The Voyage it belongs to. Local state is kept per Voyage and item.
  voyage: string
  // The item's identity, the same across its revisions: `decision-<entry>`, `handback-<assignment>`.
  key: string
  // The exact revision shown. Any change to what the owner is asked makes a new one.
  revision: string
  // What First mate is told the words are about.
  about: { kind: 'Decision' | 'Result'; id: string; name: string }
}

// What the owner dismissed, at which revision. Kept in this view.
export type Talk = { dismissed: Map<string, string> }

export const itemOf = (s: Subject) => JSON.stringify([s.voyage, s.key])

// Dismissed only at the revision shown. A new revision returns to attention, said once.
export function talkState(t: Talk | undefined, s: Subject) {
  const at = t?.dismissed.get(itemOf(s))
  return { collapsed: at === s.revision, returned: at !== undefined && at !== s.revision }
}

// After the item's own Open, and what is done less often behind More. Each names the item it acts on.
export function talkActions(s: Subject, describedBy: string): string {
  const k = e(s.key), press = (act: string, more: string, face: string) => `<button type="button" id="talk-${act}-${k}" data-talk="${act}" data-talk-key="${k}"${more} aria-describedby="${e(describedBy)}">${face}</button>`
  return `<div data-talk-actions>${press('discuss', ' data-ask-mate', 'Discuss')}${press('more', ' aria-haspopup="menu" aria-label="More" title="More"', icon('more'))}</div>`
}

/** The same two as plain words, on a card. The second puts it off at once. */
export const talkWords = (s: Subject, describedBy: string) => `<div data-now-words><button type="button" id="talk-discuss-${e(s.key)}" data-talk="discuss" data-talk-key="${e(s.key)}" data-ask-mate aria-describedby="${e(describedBy)}">Discuss</button><button type="button" id="talk-more-${e(s.key)}" data-talk="dismiss" data-talk-key="${e(s.key)}" aria-describedby="${e(describedBy)}">Not now</button></div>`

// A dismissed item keeps its row, its count and its Open. Reopen undoes it.
export function talkCollapsed(s: Subject, describedBy: string): string {
  const k = e(s.key)
  return `<div data-talk-actions><button type="button" id="talk-reopen-${k}" data-talk="reopen" data-talk-key="${k}" aria-describedby="${e(describedBy)}">Reopen</button></div>`
}
