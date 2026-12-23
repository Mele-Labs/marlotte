import { escape as e, icon } from '../design/ui'

// Explain, Discuss, Clarify and Dismiss on something that asks the owner, where it appears
// (docs/crew/inline-discussion.md). The host builds each Subject from records it read and
// validated; nothing here comes from the author's own choice of recipient. A Voyage decision
// and a handback are the first subjects; a v2 artifact or fragment builds the same shape.
//
// Nothing here sends. Discuss and Clarify stay drafts in this view until the host can prove
// who raised the item at this revision (Ship role, binding and epoch) and offer a guarded post.
// Only the item's own form, such as Record answer, submits anything.
export type Subject = {
  // The Voyage it belongs to. Local state is kept per Voyage, item and panel.
  voyage: string
  // The item's identity, the same across its revisions: `decision-<entry>`, `handback-<assignment>`.
  key: string
  // The exact revision shown. Any change to what the owner is asked makes a new one.
  revision: string
  // Its place in the record, said to the owner: "Journal entry 7".
  where: string
  // The exact passage under discussion, as recorded.
  passage: string
  // Who recorded it, by name, as the record says. Recorded is not authenticated authorship.
  author?: string
  // What the record holds about why and with what effect, each part already escaped HTML.
  explains: { label: string; html: string }[]
  // A drafted question for the author when the record holds no reasoning.
  missing?: string
  // What Clarify can ask about: the whole item first, then each option.
  about: { label: string; draft: string }[]
  // Its state in plain words, unescaped: verification, assignment, options. A draft keeps the
  // facts it was begun under, so a change that leaves the passage alone can still be named.
  facts?: Fact[]
}
export type Fact = { label: string; text: string }

export type Panel = 'explain' | 'discuss' | 'clarify'
// One panel's draft. `revision`, `passage` and `facts` are what the owner first wrote against,
// and stay so while they edit, so a later change keeps showing beside it. `edited` is false
// while the text is still a drafted template, which a new revision regenerates. `about` and
// `topic` are Clarify's choice, by place and by name.
export type Draft = { revision: string; passage: string; facts?: Fact[]; text: string; edited: boolean; about: number; topic: string }
// The owner's local state for these controls: one panel open at a time, what they dismissed at
// which revision, and each panel's draft. Only the drafts are kept on this Mac, the rest in this view.
export type Talk = {
  open?: { item: string; panel: Panel }
  dismissed: Map<string, string>
  drafts: Map<string, Draft>
}

export const panels: Panel[] = ['explain', 'discuss', 'clarify']
const names: Record<Panel, string> = { explain: 'Explain', discuss: 'Discuss', clarify: 'Clarify' }
export const itemOf = (s: Subject) => JSON.stringify([s.voyage, s.key])
export const draftOf = (s: Subject, p: Panel) => JSON.stringify([s.voyage, s.key, p])

// The drafted texts a panel starts from, in Clarify's order.
export function templates(s: Subject, p: Panel): { label: string; draft: string }[] {
  return p === 'clarify' ? s.about : p === 'explain' && s.missing !== undefined ? [{ label: '', draft: s.missing }] : []
}

// What a panel's field holds now. Edited words are kept as written, with their choice matched by
// name. An untouched template follows the revision: the same one keeps its choice, a new one
// starts again from the first, drafted from what is asked now.
export function drafted(s: Subject, t: Talk | undefined, p: Panel): { text: string; about: number; draft?: Draft } {
  const d = t?.drafts.get(draftOf(s, p)), list = templates(s, p)
  const at = (i: number) => i >= 0 && i < list.length ? i : 0
  if (d?.edited) {
    const same = d.revision === s.revision && list[d.about]?.label === d.topic
    return { text: d.text, about: same ? d.about : at(list.findIndex(x => x.label === d.topic)), draft: d }
  }
  const about = d && d.revision === s.revision ? at(d.about) : 0
  return { text: list[about]?.draft ?? '', about }
}

// Dismissed only at the revision shown. A new revision returns to attention, said once.
export function talkState(t: Talk | undefined, s: Subject) {
  const at = t?.dismissed.get(itemOf(s))
  return { collapsed: at === s.revision, returned: at !== undefined && at !== s.revision }
}

// Whether the owner has a panel open on it, or words of their own in one.
export const begun = (t: Talk | undefined, s: Subject) => t?.open?.item === itemOf(s) || panels.some(p => t?.drafts.get(draftOf(s, p))?.edited)

const shownPanel = (s: Subject, t: Talk | undefined) => t?.open?.item === itemOf(s) ? t.open.panel : undefined

// Discuss, after the item's own Open, and what is done less often behind More. Each names the item
// it acts on. Dismiss is only for one that still waits. Explain and Clarify are gone from here; one
// the owner had already written in keeps its button, so their words can still be read.
export function talkActions(s: Subject, t: Talk | undefined, describedBy: string, waits = true): string {
  const k = e(s.key), shown = shownPanel(s, t)
  const kept = panels.filter(p => p === 'discuss' || shown === p || t?.drafts.get(draftOf(s, p))?.edited)
  return `<div data-talk-actions>${kept.map(p => `<button type="button" id="talk-${p}-${k}" data-talk="${p}" data-talk-key="${k}" aria-expanded="${shown === p}"${shown === p ? ` aria-controls="talk-panel-${k}"` : ''} aria-describedby="${e(describedBy)}">${names[p]}</button>`).join('')}${waits ? `<button type="button" id="talk-more-${k}" data-talk="more" data-talk-key="${k}" aria-haspopup="menu" aria-label="More" title="More" aria-describedby="${e(describedBy)}">${icon('more')}</button>` : ''}</div>`
}

// A dismissed item keeps its row, its count and its Open. Reopen undoes it.
export function talkCollapsed(s: Subject, describedBy: string): string {
  const k = e(s.key)
  return `<div data-talk-actions><button type="button" id="talk-reopen-${k}" data-talk="reopen" data-talk-key="${k}" aria-describedby="${e(describedBy)}">Reopen</button></div>`
}

const quote = (text: string) => `<blockquote data-talk-passage>${e(text)}</blockquote>`

// What changed under a draft, said only where it can be named: the passage before and now, then
// each fact the draft and the item both state, with its old and new words. A change to anything
// else in the revision is said to be unknown, without a guess at what it was.
function whatChanged(d: Draft, s: Subject): string {
  const was = new Map((d.facts ?? []).map(f => [f.label, f.text]))
  const facts = (s.facts ?? []).filter(f => was.has(f.label) && was.get(f.label) !== f.text)
    .map(f => `<p data-talk-fact>${e(f.label)}: “${e(was.get(f.label)!)}”, now “${e(f.text)}”.</p>`).join('')
  const passage = d.passage !== s.passage ? `<p>Before</p>${quote(d.passage)}<p>Now</p>${quote(s.passage)}` : ''
  return passage + facts || '<p data-talk-fact>Marlotte can’t say what changed.</p>'
}

// The field, after the line that says nothing is sent, which it names along with any change.
function field(s: Subject, t: Talk | undefined, p: Panel, label: string): string {
  const k = e(s.key), id = `talk-field-${p}-${k}`
  const { text, draft } = drafted(s, t, p)
  const stale = draft && draft.revision !== s.revision ? draft : undefined
  const changed = stale ? `<div id="talk-changed-${p}-${k}" data-talk-changed role="status"><p><strong>Changed since you wrote this.</strong></p>${whatChanged(stale, s)}</div>` : ''
  const described = `talk-unsent-${k}` + (stale ? ` talk-changed-${p}-${k}` : '')
  return `${changed}<p id="talk-unsent-${k}" data-talk-unsent>Draft only · Nothing is sent</p>
    <label for="${id}">${label}</label><textarea id="${id}" rows="3" data-talk-field="${k}" data-talk-for="${p}" aria-describedby="${described}">${e(text)}</textarea>`
}

// What the host already shows beside the panel, so the panel doesn't repeat it: the passage, as a
// card's heading, and Explain's parts by label, such as options offered as the answer's choices.
export type Seen = { passage?: boolean; explains?: string[] }

// The open panel, under the actions. Closing it returns focus to its action and keeps the draft.
export function talkPanel(s: Subject, t: Talk | undefined, seen: Seen = {}): string {
  const p = shownPanel(s, t)
  if (!p) return ''
  const k = e(s.key)
  const who = s.author ? e(s.author) : ''
  const title = { explain: 'What the record says', discuss: who ? 'Discuss with ' + who : 'Discuss', clarify: who ? 'Ask ' + who + ' to clarify' : 'Ask to clarify' }[p]
  let body = ''
  if (p === 'explain') {
    const explains = s.explains.filter(x => !seen.explains?.includes(x.label))
    body = (explains.length ? '<dl>' + explains.map(x => `<dt>${e(x.label)}</dt><dd>${x.html}</dd>`).join('') + '</dl>' : '') +
      (s.missing !== undefined ? `<p data-talk-missing>No reasoning was recorded.</p>${field(s, t, p, who ? 'Question for ' + who : 'Question for whoever raised this')}` : '')
  } else {
    // Who raised it, as the record says. Nothing here is addressed or delivered to them. With no
    // recorder the author is unknown; no holder or other role is put in its place.
    const audience = `<p data-talk-audience>${who ? 'Raised by ' + who + ', as recorded' : 'Author unknown · The record doesn’t say who raised this'}</p>`
    const { about } = drafted(s, t, p)
    const choices = p === 'clarify' && s.about.length > 1 ? `<label for="talk-about-${k}">Ask about</label><select id="talk-about-${k}" data-talk-about="${k}">${s.about.map((a, i) =>
      `<option value="${i}"${i === about ? ' selected' : ''}>${e(a.label)}</option>`).join('')}</select>` : ''
    body = (seen.passage ? '' : quote(s.passage)) + `<p class="journey-note">${e(s.where)}</p>` + audience + choices +
      field(s, t, p, p === 'discuss' ? 'Your message' : 'Your request') +
      (p === 'clarify' ? '<p class="journey-note">A revised question needs a fresh answer.</p>' : '')
  }
  return `<section id="talk-panel-${k}" data-talk-panel="${p}" aria-labelledby="talk-title-${k}">
    <h3 id="talk-title-${k}" tabindex="-1">${title}</h3>${body}
    <button type="button" id="talk-close-${k}" data-talk="close" data-talk-key="${k}">Close</button>
  </section>`
}
