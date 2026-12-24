import { escape as e, icon, type Icon } from '../components/module-menu'
import { codeHTML } from './blocks-code'
import { BRANCH, PLAY, frame, low, panel, since, type Notice, type Setting } from './blocks-frame'
import { pickRef, refName } from './blocks-file'
import { port } from './blocks-port'
import type { CheckBlock, DecisionBlock } from './blocks-source'

// A decision, quoted as it stands. How a decision itself looks belongs to design/decisions: this is
// the frame around it, and plain words inside.
export function drawDecision(b: DecisionBlock): string {
  const d = port().decisions().find(x => x.id === b.id)
  if (!d) return frame({ head: [{ text: 'Decision', mark: icon('diamond') }], notice: { tone: 'attention', mark: 'blocked', text: 'This decision can’t be found', more: 'These are the words in the Page.', does: [] }, body: `<div data-bk-words><p>${e(b.text)}</p></div>` })
  const last = d.revisions.length, r = d.revisions[(b.fixed ? b.revision : last) - 1], was = d.revisions[b.revision - 1], moved = !b.fixed && last > b.revision
  // Words he kept can't be read as what holds now.
  const old = b.fixed && last > b.revision, on = (at: number) => new Date(at).toDateString() === new Date().toDateString() ? 'today' : 'on ' + since(at)
  const notice: Notice | undefined = moved ? { tone: 'attention', mark: 'reset', text: 'You changed this decision', more: `${since(r.at)}. It was “${was.words}”`, does: [['still', 'My words still fit'], ['fix', 'Keep the old one']] } : undefined
  return frame({ head: [{ does: 'story', text: 'Decision', label: 'Where this decision stands', mark: icon('diamond') }, { text: `You decided this ${on(r.at)}` }],
    end: old ? [{ does: 'story', text: '', html: `<b data-bk-replaced>Replaced ${on(d.revisions.at(-1)!.at)}</b>`, label: 'Replaced, see the words now' }] : [], notice,
    body: `<div data-bk-words>${b.asks ? `<small>${e(r.question)}</small>` : ''}<p${old ? ' data-old' : ''}>${e(r.words)}</p></div>` })
}
export function decisionStory(at: Element, id: string) {
  const d = port().decisions().find(x => x.id === id)!
  panel(at, 'Decision', `<div data-bk-story><h3>${e(d.revisions.at(-1)!.question)}</h3><ol>${[...d.revisions].reverse().map((r, i) => `<li${i ? '' : ' data-now'}><p>${e(r.words)}</p><small>You, ${low(since(r.at))}</small></li>`).join('')}</ol>${d.follows.length ? `<h4>What follows it</h4><ul>${d.follows.map(f => `<li>${e(f)}</li>`).join('')}</ul>` : ''}</div>`)
}
export const decisionSettings = (b: DecisionBlock, change: (x: Partial<DecisionBlock>) => void): Setting[] => [
  { label: 'Show the question', on: b.asks, set: (asks: boolean) => change({ asks }) },
  { label: 'When it changes', now: b.fixed ? 'fixed' : 'live', options: [['live', 'Follow it'], ['fixed', 'Keep this one']], set: (v: string) => change({ fixed: v === 'fixed' }) }]

// A command and what it last said, on which code. A pass on older code is never shown as a pass now.
const STATES: Record<string, [Icon, string, string]> = { passed: ['done', 'success', 'Passed'], failed: ['refused', 'failure', 'Failed'], running: ['running', 'execution', 'Running'], never: ['ring', 'muted', 'Not run yet'], behind: ['reported', 'attention', 'Out of date'] }
// What it said on one branch says nothing about another.
export const stands = (id: string, on: string) => { const c = port().checks().find(x => x.id === id); return c && (c.on !== on ? 'never' : c.state === 'passed' && c.behind ? 'behind' : c.state) }
export function drawCheck(b: CheckBlock): string {
  const c = port().checks().find(x => x.id === b.id)!, state = stands(b.id, b.on)!, [mark, tone, name] = STATES[state], running = state === 'running'
  const more = running ? (c.output.at(-1) ?? 'Starting') : state === 'never' ? '' : `${c.said}, ${low(since(c.at!))}, in ${c.took} s`
  const lines = running ? [] : state !== 'never' && b.output || state === 'failed' ? c.output.slice(-6) : []
  return frame({ head: [{ text: c.name, mark: icon('terminal') }, { does: 'branch', text: refName('', b.on), label: 'On ' + refName('', b.on) + ', choose another', mark: port().refs('').find(r => r.id === b.on)?.kind === 'worktree' ? icon('folder') : BRANCH }],
    end: [{ does: running ? 'busy' : 'run', text: running ? 'Running' : 'Run', mark: PLAY, label: 'Run ' + c.command }],
    body: `<div data-bk-check data-tone="${tone}">${icon(mark)}<p><strong>${name}</strong>${more ? `<span>${e(more)}</span>` : ''}${state === 'behind' ? `<span>${c.behind === 1 ? 'One change' : c.behind + ' changes'} since, so this says nothing about the code now.</span>` : ''}</p><code>${e(c.command)}</code></div>${lines.length ? `<div data-bk-code data-output>${codeHTML(lines, 1, false)}</div>` : ''}` })
}
export const checkSettings = (b: CheckBlock, change: (x: Partial<CheckBlock>) => void, again: () => void): Setting[] => [
  { label: 'Run on', opens: refName('', b.on), mark: BRANCH, run: at => pickRef(at, '', b.on, on => { change({ on }); again() }) },
  { label: 'Show the last lines', on: b.output, note: b.output ? '' : 'They show by themselves when it fails.', set: (output: boolean) => change({ output }) }]
