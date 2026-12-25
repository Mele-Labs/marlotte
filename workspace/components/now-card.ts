// A step at work, on its Voyage's overview: who has it, what it gives the owner, and under that what they are doing.
// The look is this file and blocks/nowcard.css. journal.ts says which steps there are and what is known of each.
import { crewLamp, toolLamp, voyageLamp, type Lamp } from './lamp'
import { asRead, working, type Doing } from './at-work'
import { cardFace, faceRow } from './face-row'
import { handHTML, lacksWords, stillOwners, type Hand } from './hand'
import { person } from './person'
import { clock, when } from './when'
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
 * its result back, `again` that its result no longer stands, `now` its changes and checks, and `moves` the buttons that move it on. */
export type Known = {
  step: { id: string; status: string; title: string; role?: string; outcome?: string; hold?: string; hand?: Hand; lacks?: { of?: string[]; lost?: true; told: boolean }; assignment?: { entry?: string; holder: { role: string } } }
  title: string; face: (role: string, atWork?: boolean) => string; does?: Doing; act: boolean; asked: boolean
  moves: string; now: string; back?: string | true; again?: string; problem?: { issue: string; words: string }
  // What its result says, and who acts next on one that is held or failed.
  came?: string; then?: string
  // Whether it is all there is to say of the Voyage now, with nobody on it.
  alone?: boolean
  // What the owner is asked about it: to look at its result, to answer whoever does it, or to move on one that stands still.
  // `does` is what the button presses, `says` the question itself, and `talk` the plain words under it.
  ask?: { entry: string; said: string; about: 'result' | 'answer' | 'still'; does: string; word: string; first: boolean; says?: string; note?: string; talk?: string } }
const whose = (s: Known['step']) => s.assignment?.holder.role ?? s.role
const faceOf = (k: Known, atWork = false) => { const who = whose(k.step); return who ? k.face(who, atWork) : `<span class="face" data-monogram aria-hidden="true">${icon('ring')}</span>` }
const sentBack = (back: Known['back']) => !back ? '' : back === true ? 'It was sent back.' : `You sent it back: “${e(shortName(unmarked(back.trim()), '…', 160))}”`

const press = (k: Known, word: string, wide = false) => `<button type="button" id="open-${e(k.ask!.entry)}" ${k.ask!.does}${k.ask!.first ? ' class="primary" aria-keyshortcuts="Meta+Shift+D"' : ''}${wide ? ' data-now-press' : ''} aria-describedby="${e(k.ask!.said)}">${e(word)}</button>`
const short = (words: string, most = 160) => worded(shortName(unmarked(words.trim().split('\n', 1)[0]), '…', most))
// Words too long to stand beside what stopped it get the width of the card.
const long = (k: Known) => k.ask?.about === 'still' && k.ask.word.length > 10
// The band: whoever is seen at work, or a light with what stopped it and what can be pressed about it.
function band(k: Known): string {
  const s = k.step, who = whose(s), name = e(who ? person(who) : ''), hand = stopped(s) ? handHTML(s) : ''
  const says = (light: string, words: string, tone = 'quiet', button = k.ask?.about === 'still' ? long(k) ? '' : press(k, k.ask.word) : k.moves) => `<div data-now-band data-tone="${tone}">${light}<div>${words}</div>${button}</div>`
  // One that stands still says so in its own words, where the step has none for it.
  const still = k.ask?.about === 'still' && !hand ? worded(k.ask.says ?? '') : '', then = still || k.then
  const why = (words?: string) => (words ? `<p data-now-why>${worded(words)}</p>` : '') + (then && !hand ? `<p data-now-why>${then}</p>` : '')
  if (k.ask?.about === 'result' && s.status === 'held') return says(voyageLamp('held'), `<p>On hold, with a result to look at</p>${why(s.hold)}`, 'attention', '')
  if (k.ask?.about === 'result' && s.status !== 'failed') return says(crewLamp('wait', who), `${name} finished this`, 'attention', '')
  if (k.ask?.about === 'answer') return says(crewLamp('wait', who), `${name} can’t go on until you answer`, 'attention', '')
  if (s.status === 'held') return says(voyageLamp('held'), `<p>On hold</p>${why(s.hold)}`)
  if (s.hand?.state === 'giving') return says(crewLamp('lit', who), `${name} is starting`)
  if (s.status === 'failed') return says(voyageLamp('block'), `<p>${name ? `${name} couldn’t do this` : 'This couldn’t be done'}</p>${k.ask?.about === 'result' ? '' : `<p data-now-why>${k.came ? `“${short(k.came)}”` : 'No reason was recorded.'}</p>`}${why()}${hand}`, 'failure', k.ask?.about === 'result' ? '' : undefined)
  if (s.hand?.state === 'ready') {
    const at = k.moves.indexOf('<p data-hand'), after = at < 0 ? '' : k.moves.slice(at), start = k.ask ? press(k, k.ask.word) : (at < 0 ? k.moves : k.moves.slice(0, at)).replace('<button type="button"', '<button type="button" class="primary"')
    return says(crewLamp('lit', who), 'Ready to start', 'go', start + after)
  }
  if (hand || still) return says(crewLamp('lit', who), hand || still, still || stillOwners(s) ? 'attention' : 'quiet')
  if (k.asked || k.does === 'wait' || k.does === 'asks') return says(crewLamp('wait', who), `${name} is waiting on you`, 'attention', who ? `<button type="button" class="primary" data-open-asker="${e(who)}">Answer</button>` : '')
  // Other work of theirs may be what they are on, so what they are doing isn't said of this.
  if (k.does === 'busy') return says(crewLamp('lit', who), `${name} is working, and hasn’t said on which step`)
  if (who && k.does === 'work') return `<div data-now-band data-doing="${e(who)}">${doingHTML(who, seenDoing(who) ?? { words: `${person(who)} is working`, lamp: 'think', since: '' })}</div>`
  // Its own session isn't in view, and what gave them the step knows they are on it.
  if (s.hand?.state === 'working') return says(crewLamp('lit', who), `${name} is working`)
  if (k.alone) return says(voyageLamp('off'), 'Nobody is working on this yet')
  if (who && k.does === 'rest') return says(crewLamp('lit', who), `${name} isn’t working now`)
  const lost = who ? `Marlotte can’t see what ${name} is doing right now` : 'Nobody is recorded on this', asks = `Where does “${unmarked(s.title)}” stand?`
  return says(crewLamp('lit', who), `<p>${lost}</p><p data-now-why>First mate can find out.</p>`, 'quiet', k.act ? `<button type="button" data-ask-mate data-discuss-step="${e(asks)}">Ask First mate</button>` : k.moves)
}
const stopped = (s: Known['step']) => !!s.hand && !['working', 'giving', 'accepted'].includes(s.hand.state)
const shell = (inside: string, attrs = '') => `<div data-now-card${attrs}>${inside}</div>`
export function stepCard(k: Known): string {
  const s = k.step, ask = k.ask, foot = band(k), line = (words: string, attr: string) => words && `<p ${attr}>${words}</p>`, result = ask?.about === 'result'
  const main = result ? short(k.came ?? '') : ask?.about === 'answer' && ask.says ? worded(ask.says) : worded(s.outcome ?? '')
  return shell(`<div data-now-face>${cardFace(faceOf(k, k.act && k.does === 'work'))}</div>
    <div data-now-says><button type="button" ${result ? ask.does : `data-open-step="${e(s.id)}"`}${ask ? ` id="${e(ask.said)}"` : ''}>${k.title}</button>${line(main, ask?.about === 'answer' ? 'data-now-asks' : 'data-step-outcome')}${line(ask?.note ?? '', 'data-now-note')}${line(sentBack(k.back), 'data-now-back')}${line(result ? '' : k.again ?? '', 'data-now-again')}${stopped(s) || result ? '' : handHTML(s)}${result ? '' : line(worded(lacksWords(s)), 'data-lacks')}${k.problem ? line(k.problem.words, `data-verification data-problem="${e(k.problem.issue)}"`) : ''}${k.now}${foot.includes('data-doing') ? k.moves : ''}</div><div data-now-live>${foot}${result || ask?.about === 'answer' || long(k) ? `<div data-now-foot>${press(k, result ? 'Look at it' : long(k) ? ask!.word : 'Answer', true)}${ask!.talk ?? ''}</div>` : ''}</div>`,
  ` data-step="${e(s.id)}" data-status="${e(s.status)}"${s.status === 'running' && !result ? ` data-current-work data-running-role="${e(s.assignment?.holder.role ?? '')}"` : ''}`)
}
/** First mate's own card, where there is no step to speak of. */
export const mateCard = ({ face, title, line = '', button = '' }: { face: string; title: string; line?: string; button?: string }) =>
  shell(`<div data-now-face>${cardFace(face)}</div><div data-now-says data-now-title>${title}${line && `<p>${line}</p>`}</div>${button && `<div data-now-foot>${button}</div>`}`, ' data-now-mate')
// How many steps, and when the last of them was accepted, where that is known.
function accepted(at: string[]): string {
  const last = [...at].sort().at(-1)!, said = when(last), today = new Date(last).toDateString() === clock.now().toDateString()
  return `${at.length} ${at.length === 1 ? 'step' : 'steps'}${said && `, ${at.length === 1 ? '' : 'the last '}${today ? 'at' : 'on'} ${said}`}`
}
/** Every step is accepted: that comes first, with what is left. */
export const doneCard = (face: string, yours: boolean, left: number, at: string[], act: boolean) => shell(`<div data-now-face>${cardFace(face)}</div><div data-now-says data-now-title><p>${yours ? 'You accepted everything' : 'Everything is accepted'}</p><p>${left ? `${left} ${left === 1 ? 'thing still needs' : 'things still need'} you.` : e(accepted(at))}</p></div>${act && !left ? '<div data-now-foot><button type="button" data-ask-mate data-discuss-step="Everything in this Voyage’s plan is accepted. What comes next?">Ask First mate what comes next</button></div>' : ''}`, ' data-now-done')
// What comes next: one row, or a card where there is something to press about it or nothing else is going on.
export function nextStep(of: Known, alone = false): string {
  const k = { ...of, alone }
  const s = k.step, who = whose(s)
  return '<h2>Next</h2>' + (alone || k.moves || k.ask || stillOwners(s) ? stepCard(k)
    : `<ul>${faceRow({ face: faceOf(k), title: k.title, line: sentBack(k.back) || k.again || worded(s.outcome ?? ''), side: who ? e(person(who)) : '', attrs: `data-open-step="${e(s.id)}"` })}</ul>`)
}
