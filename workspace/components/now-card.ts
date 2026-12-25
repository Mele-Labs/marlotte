// A step at work, on its Voyage's overview: who has it, what it gives the owner, and under that what they are doing.
// The look is this file and blocks/nowcard.css. journal.ts says which steps there are and what is known of each.
import { crewLamp, toolLamp, voyageLamp, type Lamp } from './lamp'
import { asRead, working, type Doing } from './at-work'
import { cardFace, faceRow } from './face-row'
import { handHTML, lacksWords, stillOwners, type Hand } from './hand'
import { person } from './person'
import { clock } from './when'
import { escape as e, icon, shortName, unmarked, worded } from '../design/ui'

// What a tool the app saw start is doing. One it doesn't know by name is only work.
const DOES: Record<string, string> = { Read: 'is reading a file', Edit: 'is editing a file', MultiEdit: 'is editing a file', Write: 'is writing a file', Bash: 'is running a command', Grep: 'is searching the code', Glob: 'is looking for files', WebSearch: 'is searching the web', WebFetch: 'is reading a web page' }
/** What the app sees `role` doing now, and since when. Nothing where it doesn't see them at work. */
export function seenDoing(role: string): { words: string; lamp: Lamp; since: string } | undefined {
  const rows = asRead.crew?.state === 'ready' ? asRead.crew.roles.filter(r => r.name === role) : [], [r] = rows
  if (rows.length !== 1 || !working(r)) return
  const tools = (r.thread ?? []).filter(i => i.kind === 'tool' && i.running), last = tools.at(-1)?.name ?? '', same = tools.every(t => t.name === last)
  return { words: `${person(role)} ${tools.length && same ? DOES[last] ?? 'is working' : 'is working'}`, lamp: last ? toolLamp(last, role) : 'think', since: r.since ?? '' }
}
/** How long, in whole minutes. The first one isn't counted. */
export function lasting(since: string, now = clock.now()): string {
  const minutes = Math.floor((now.getTime() - Date.parse(since)) / 60_000)
  return !(minutes >= 1) ? '' : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`
}
// The words and the time in the band of one the app sees at work. browser/at-work-now.ts keeps them true between two draws.
export const doingHTML = (role: string, d: NonNullable<ReturnType<typeof seenDoing>>) => `${crewLamp(d.lamp, role, 'on')}<span>${e(d.words)}</span><time>${lasting(d.since)}</time>`

/** What journal.ts knows of a step. `does` is what is seen of whoever holds it, `back` what the owner said when they sent
 * its result back, `now` its changes and checks, and `moves` the buttons that move it on. */
export type Known = {
  step: { id: string; status: string; title: string; role?: string; outcome?: string; hold?: string; hand?: Hand; lacks?: { of?: string[]; lost?: true; told: boolean }; assignment?: { holder: { role: string } } }
  title: string; face: (role: string, atWork?: boolean) => string; does?: Doing; act: boolean; asked: boolean
  moves: string; now: string; back?: string | true; problem?: { issue: string; words: string } }
const whose = (s: Known['step']) => s.assignment?.holder.role ?? s.role
const faceOf = (k: Known, atWork = false) => { const who = whose(k.step); return who ? k.face(who, atWork) : `<span class="face" data-monogram aria-hidden="true">${icon('ring')}</span>` }
const sentBack = (back: Known['back']) => !back ? '' : back === true ? 'It was sent back.' : `You sent it back: “${e(shortName(unmarked(back.trim()), '…', 160))}”`

// The band: whoever is seen at work, or a light with what stopped it and what can be pressed about it.
function band(k: Known): string {
  const s = k.step, who = whose(s), name = e(who ? person(who) : ''), hand = stopped(s) ? handHTML(s) : ''
  const says = (light: string, words: string, tone = 'quiet') => `<div data-now-band data-tone="${tone}">${light}<div>${words}</div>${k.moves}</div>`
  if (s.status === 'held') return says(voyageLamp('held'), 'On hold')
  if (hand) return says(crewLamp('lit', who), hand, stillOwners(s) ? 'attention' : 'quiet')
  if (k.asked || k.does === 'wait' || k.does === 'asks') return says(crewLamp('wait', who), `${name} is waiting on you`, 'attention')
  if (who && (k.does === 'work' || k.does === 'busy')) return `<div data-now-band data-doing="${e(who)}">${doingHTML(who, seenDoing(who) ?? { words: `${person(who)} is working`, lamp: 'think', since: '' })}</div>`
  return says(crewLamp('lit', who), !s.assignment ? 'Nobody is recorded on this' : k.does === 'rest' ? `${name} isn’t working now` : `${name} has this. Activity unknown.`)
}
const stopped = (s: Known['step']) => !!s.hand && !['working', 'accepted'].includes(s.hand.state)
export function stepCard(k: Known): string {
  const s = k.step, foot = band(k), line = (words: string, attr: string) => words && `<p ${attr}>${words}</p>`
  return `<div data-now-card data-step="${e(s.id)}" data-status="${e(s.status)}" data-current-work data-running-role="${e(s.assignment?.holder.role ?? '')}"><div data-now-face>${cardFace(faceOf(k, k.act && k.does === 'work'))}</div>
    <div data-now-says><button type="button" data-open-step="${e(s.id)}">${k.title}</button>${line(worded(s.outcome ?? ''), 'data-step-outcome')}${line(worded(s.hold ?? ''), 'data-hold-why')}${line(sentBack(k.back), 'data-now-back')}${stopped(s) ? '' : handHTML(s)}${line(worded(lacksWords(s)), 'data-lacks')}${k.problem ? line(k.problem.words, `data-verification data-problem="${e(k.problem.issue)}"`) : ''}${k.now}${foot.includes('data-doing') ? k.moves : ''}</div>${foot}</div>`
}
// What comes next: one row, or a card where there is something to press about it.
export function nextStep(k: Known): string {
  const s = k.step, who = whose(s)
  return '<h2>Next</h2>' + (k.moves || stillOwners(s) ? stepCard(k)
    : `<ul>${faceRow({ face: faceOf(k), title: k.title, line: sentBack(k.back) || worded(s.outcome ?? ''), side: who ? e(person(who)) : '', attrs: `data-open-step="${e(s.id)}"` })}</ul>`)
}
