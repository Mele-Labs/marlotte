// The lines under a plan's steps: what it handles when something goes wrong, and what it won't do. Each comes with the
// step that keeps it (desktop/plan-lines.cjs), and is never drawn there, as the words say it. Every word is escaped.
import { worded } from '../design/ui'

export type PlanLine = { list: 'wrong' | 'wont'; what: string; then: string }
type Lined = { id: string; lines?: PlanLine[] }

const LISTS = [['wrong', 'If something goes wrong'], ['wont', 'What this won’t do']] as const
const inList = (steps: readonly Lined[], list: PlanLine['list']) => steps.flatMap(s => (s.lines ?? []).filter(l => l.list === list).map(l => ({ ...l, step: s.id })))
const lists = (steps: readonly Lined[], draw: (title: string, lines: PlanLine[], list: string) => string) => LISTS.map(([list, title]) => { const lines = inList(steps, list); return lines.length ? draw(title, lines, list) : '' }).join('')

// Under the steps of the Plan tab.
export const planLinesHTML = (steps: readonly Lined[]) => lists(steps, (title, lines, list) =>
  `<section data-plan-lines aria-labelledby="plan-${list}"><h3 id="plan-${list}">${title}</h3><ul>${lines.map(l => `<li><p>${worded(l.what)}</p><p>${worded(l.then)}</p></li>`).join('')}</ul></section>`)
// Under the steps of First mate's card.
export const cardLinesHTML = (steps: readonly Lined[]) => lists(steps, (title, lines) =>
  `<div data-own-lines><p><strong>${title}</strong></p><ul>${lines.map(l => `<li><span>${worded(l.what)}</span><small>${worded(l.then)}</small></li>`).join('')}</ul></div>`)

// What is new, changed or gone in each list, as a row for each. A line that only went to another step reads the same.
export const lineChanges = (from: readonly Lined[], to: readonly Lined[]) => LISTS.flatMap(([list, title]) => {
  const was = inList(from, list), left: typeof was = [], out: string[] = []
  const row = (what: string, l: PlanLine, old?: PlanLine) => `<li><strong>${what} in “${title}”</strong> <span>${worded(l.what)}</span><small>${worded(l.then)}</small>${old ? `<small>Was: ${[old.what !== l.what && old.what, old.then !== l.then && old.then].filter(x => x !== false).map(worded).join(' ')}</small>` : ''}</li>`
  const take = (hit: (l: typeof was[number]) => boolean) => { const n = was.findIndex(hit); return n < 0 ? undefined : was.splice(n, 1)[0] }
  for (const l of inList(to, list)) if (!take(x => x.what === l.what && x.then === l.then)) left.push(l)
  for (const l of left) { const old = take(x => x.what === l.what) ?? take(x => x.step === l.step); out.push(old ? row('Changed', l, old) : row('New', l)) }
  return [...out, ...was.map(l => row('Dropped', l))]
})

// What a step the owner accepted says otherwise now, `was` being what they accepted. Its two titles stand side by
// side only where the title or the result changed, and the result, which the page has above, only where that did. A line is named with its list, as under Approve.
type Asked = { title?: string; outcome?: string; lines?: PlanLine[] }
export const relinedHTML = (was: Asked | undefined, now: Lined) => { const rows = was?.lines ? lineChanges([{ id: now.id, lines: was.lines }], [now]) : []; return rows.length ? `<ul data-approve-changes>${rows.join('')}</ul>` : '' }
export function rewordedHTML(was: Asked, now: Asked & Lined): string {
  const ends = (was.outcome ?? '') !== (now.outcome ?? ''), other = ends || was.title !== now.title, rows = relinedHTML(was, now)
  return !other && !rows ? '' : `<section data-reworded aria-label="What changed">${other ? ([['When you accepted it', was], ['Now', now]] as const).map(([name, x]) => `<div><small>${name}</small><p><strong>${x.title ? worded(x.title) : 'Its words weren’t kept.'}</strong></p>${ends && x.outcome ? `<p>${worded(x.outcome)}</p>` : ''}</div>`).join('') : ''}${rows}</section>`
}
