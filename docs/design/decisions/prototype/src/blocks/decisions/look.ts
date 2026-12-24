import { escape as e, icon, type Icon } from '../../design/ui'
import type { Answer, Decision, Draft } from './port'
import { port } from './port'

// How a decision looks: its words first, wherever it stands.
export const glyph = icon('decision' as Icon)
export const now = (d: Decision) => d.revisions.at(-1)!
export function day(at: number) {
  const then = new Date(at), today = new Date(), days = Math.round((new Date(today).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5)
  return days < 1 ? 'today' : days === 1 ? 'yesterday' : then.getDate() + ' ' + then.toLocaleDateString('en', { month: 'short', ...(then.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) })
}
const KINDS = { plan: ['step', 'steps'], pull: ['pull request', 'pull requests'], rule: ['rule', 'rules'], page: ['Page', 'Pages'], voyage: ['Voyage', 'Voyages'] } as const
export const count = (n: number, kind: keyof typeof KINDS) => `${n} ${KINDS[kind][n === 1 ? 0 : 1]}`
export const title = (role: string) => role === 'ux-principal' ? 'UX Principal' : role[0].toUpperCase() + role.slice(1).replace('-', ' ')
export const and = (x: (string | number)[]) => x.length > 1 ? x.slice(0, -1).join(', ') + ' and ' + x.at(-1) : String(x[0])
export const pulls = (n: number[]) => `pull request${n.length > 1 ? 's' : ''} ${and(n)}`
// Whether one is kept, in a mark and a few words. The list, a Voyage, a Page, a step, a conversation and its
// own page all take it from here. The whole tick, and "Kept", are only for a result Marlotte read itself.
export type State = { mark: Icon; tone: string; words: string }
const partly = 'partly' as Icon
export const MARK: Record<Answer, [Icon, string]> = { kept: ['done', 'success'], partly: [partly, 'attention'], said: ['reported', 'muted'], broken: ['refused', 'failure'], behind: ['reset', 'attention'], old: ['reset', 'muted'], waiting: ['running', 'muted'], nobody: ['unknown', 'attention'], unused: ['idle', 'muted'] }
export const passedOn = (d: Decision) => [...new Set(d.followers.flatMap(f => f.kind === 'rule' && f.found?.is === 'holds' && f.found.on ? [f.found.on] : []))].sort()
export function standing(d: Decision): State & { is: Answer } {
  const is = port().answer(d.id), rule = (what: string) => d.followers.find(f => f.kind === 'rule' && f.found?.is === what)
  const words: Record<Answer, () => string> = { kept: () => 'Kept in ' + pulls(passedOn(d)), partly: () => 'Partly checked', said: () => `${title(d.followers.find(f => f.kind === 'rule' && f.found && !f.found.seen)!.by!)} says it’s kept`, broken: () => 'Broken by ' + rule('broken')!.found!.by, behind: () => 'Checks old words', old: () => 'Check out of date', waiting: () => 'Not checked yet', nobody: () => 'Nobody checks', unused: () => 'Not used yet' }
  return { is, mark: MARK[is][0], tone: MARK[is][1], words: words[is]() }
}
// The same with what somebody thinks beside it, in a broken mark.
const over = (d: Decision) => d.replacedBy || d.ended
export const stands = (d: Decision) => over(d) ? '' : stateHTML(standing(d)) + (d.sign ? stateHTML({ mark: 'pending', tone: 'muted', words: d.sign.other ? 'May conflict' : 'May not fit' }) : '')
export const stateHTML = (s?: State) => s ? `<span data-db-state data-tone="${s.tone}">${icon(s.mark)}<span>${e(s.words)}</span></span>` : ''
export const whose = (by?: string) => by ? `${e(by)}’s words, you said yes` : 'Your words'

// One line: its words, then when. Pressed, it opens.
export function lineHTML(d: Decision, note = `Decided ${day(now(d).at)}`) {
  return `<button type="button" data-dec-line data-dec-open="${e(d.id)}">${glyph}<span><strong>${e(now(d).words)}</strong><small>${note}</small>${over(d) ? '' : `<small data-dec-stands>${stands(d)}</small>`}</span></button>`
}
// Quoted in a Page. It follows the decision, so it never says words he has since changed.
export function quoteHTML(d: Decision) {
  const changed = d.revisions.length > 1, by = d.replacedBy ? port().get(d.replacedBy) : undefined
  return `<button type="button" data-dec-quote data-dec-open="${e(d.id)}"${over(d) ? ' data-over' : ''}><strong>${e(now(d).words)}</strong><small>${glyph}<span>${by ? `Replaced: ${e(now(by).words)}` : d.ended ? `No longer holds, since ${day(d.ended)}` : `${changed ? 'Changed' : 'Decided'} ${day(now(d).at)}`}</span>${stands(d)}</small></button>`
}
// Words waiting for his yes. The same in a conversation and in Decisions.
export function draftHTML(x: Draft, place = false) {
  if (x.saved) { const d = port().get(x.saved)!; return `<div data-dec-after>${lineHTML(d, 'Saved as a decision')}</div>` }
  return `<div data-dec-draft="${e(x.id)}"><strong data-dec-words>${e(x.words)}</strong><p>Answers “${e(x.question)}”${place ? ` ${x.by ? e(x.by) + '’s words' : 'Your words'}, from ${e(x.where)}.` : ''}</p>
    <div><button type="button" class="primary" data-draft-do="save">Save as a decision</button><button type="button" data-draft-do="edit">Change the words</button><button type="button" data-draft-do="drop">Not a decision</button></div></div>`
}
