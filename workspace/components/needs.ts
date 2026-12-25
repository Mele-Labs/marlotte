import { attention, names, type Need } from '../application/attention'
import { escape as e, worded } from '../design/ui'
import { diamond } from './diamond'
import { apartWords, askHere, askPress, askRow, askWord, restHTML, together } from './hand'
import { ago, when } from './when'

// What waits may have changed since the one list was last read, so it has no number.
export const stale = () => !!attention.now() && !attention.current()

// The words and the button of one thing that needs the owner, the same in the list, on Home and in a conversation.
// One that stopped says so in its own words.
const stopped = (n: Need) => n.stuck.length && !['stopped', 'step'].includes(n.kind) ? `${names(n.stuck)} can’t go on` : ''
export const needNote = (n: Need, more = [n.more ?? '', n.name ?? '', n.until && n.until > Date.now() ? 'Until ' + when(new Date(n.until).toISOString()) : '', ago(n.at ?? NaN)]) => [stopped(n) && `<strong>${e(stopped(n))}</strong>`, ...more.map(worded)].filter(Boolean).join(' · ')
// The Voyage is named on the button, as only a real press on it may open another one.
export const needOpens = (n: Need) => `data-notice="${e(n.id)}"${n.voyage && !n.inConversation && (!n.ask || askHere(n.ask)) ? ` data-slug="${e(n.voyage)}"` : ''}`

// What waits in one Voyage, as its page has it (`waitingIn` in journal.ts), in the order of the one list and with what the
// crew asked in its conversations. What the list doesn't have yet comes after, until it does.
type Row = { key: string; tab: string; name: string; entry?: string; sent?: true; focus?: string; asker?: string; ask?: Need['ask']; need?: Need }
const isFor = (n: Need, w: Row) => n.kind === 'unsent' && w.focus ? w.key === 'told:' + n.id.slice(7)
  : /^(plan|quiz):/.test(n.id) ? w.key === n.id.split(':')[0] : !!w.entry && n.key.endsWith(':' + w.entry)
export function inListOrder<R extends Row>(voyage: string, here: R[]): (R | Row & { tab: 'overview' })[] {
  if (!attention.now()) return here
  const listed = attention.needs(voyage).flatMap((need): (R | Row & { tab: 'overview' })[] => need.ask ? [{ ...askRow(need.ask), need }] : need.inConversation
    ? [{ key: need.id, tab: 'overview', name: need.title, asker: need.key.slice(5), need }]
    // What First mate left with no plan, or with the plan as it was, has its card there, with the way on.
    : /^(planless|unchanged):/.test(need.id) ? [{ key: need.id, tab: 'overview', name: need.title, focus: 'work-over', need }]
    : here.filter(w => !w.sent && isFor(need, w)).map(w => ({ ...w, need })))
  return [...listed, ...here.filter(w => !w.asker && !w.ask && !listed.some(x => x.key === w.key))]
}

// Needs you on Home, from the one list. It has no number while that may have changed since.
// `slug` is the Voyage on screen.
export function homeNeeds(slug?: string): string {
  const all = attention.needs(), n = attention.count(), on = attention.current()
  return !n ? '' : `<section data-home-needs aria-labelledby="home-needs"><h2 id="home-needs"><span>Needs you</span>${on ? `<span data-count>${n}</span>` : ''}</h2><ul>${all.map((x, i) => {
    const own = x.before && slug
      ? `<button type="button" id="seen-gone" data-quiz-press="records-seen" data-quiz-on="${e(slug)}" data-records-seen aria-describedby="home-need-${e(x.id)}">Dismiss</button>`
      : `<button type="button" id="home-open-${e(x.id)}" ${x.ask && askHere(x.ask) ? askPress(x.ask) : needOpens(x)}${i || x.ask?.apart?.discuss ? '' : ' class="primary"'} aria-describedby="home-need-${e(x.id)}">${x.ask ? e(askWord(x.ask)) : 'Open'}</button>`
    const within = together(x.ask?.apart)
    const note = `<p data-home-note>${needNote(x)}</p>`
    return `<li${x.ask ? ` data-need="${e(x.ask.entry!)}"` : ''}>${diamond}<div><p id="home-need-${e(x.id)}">${worded(x.title)}</p>${x.ask?.apart ? (x.ask.apart.why ? `<p data-home-note>${worded(apartWords(x.ask.apart))}</p>` : '') + restHTML(x.ask.apart, within ? own : '', note) : note}${x.before ? `<p data-home-note>This Mac has no record of what First mate was sent before ${e(when(x.before))}</p>` : ''}</div>${within ? '' : own}</li>`
  }).join('')}</ul>${all.length > 2 ? `<button type="button" data-needs-all="${all.length}">Show all${on ? ' ' + n : ''}</button>` : ''}</section>`
}
