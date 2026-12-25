// A code block in a crew member's message. One marked as a shell command can be played, and holds how that
// went: the output as it comes, a line to answer on when it asks, and how it ended. Main holds the text,
// runs it and says what happened (desktop/command-run.cjs). This only draws it.
import { escape as e, icon } from '../design/ui'
export { icon }

export type OwnRun = { id: string; at: string; rev: number; kind: 'run'; of: string; block: number; folder: string; command: string; output?: string
  running?: boolean; asks?: 'line' | 'secret' | 'keys'; sure?: boolean; dropped?: string; left?: number; unrun?: string; code?: number; ms?: number; stopped?: boolean; closed?: boolean; unsent?: boolean }
export type Play = { block: number; folder: string; place: string }

// What can't be seen, or looks like a letter it isn't, is shown by its number.
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Zs}\p{DI}]/u, LOOKALIKE = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}！-～]/u
type Shown = { raw: string; html: string }
function shown(text: string): Shown[] {
  return (text.match(/[^\s]+|\s/gu) ?? []).flatMap(word => {
    const mixed = /[A-Za-z]/.test(word)
    return [...word].map(c => ({ raw: c, html: ' \n\t'.includes(c) || !(UNSEEN.test(c) || c.codePointAt(0) === 0x2800 || mixed && LOOKALIKE.test(c)) ? e(c)
      : `<mark title="${LOOKALIKE.test(c) ? 'Not the letter it looks like' : 'A character you can’t see'}">${LOOKALIKE.test(c) ? e(c) : ''}U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}</mark>` }))
  })
}
// A word with a dash in it, such as a flag, is kept whole where it fits.
function drawn(list: Shown[]): string {
  let out = '', word = '', dash = false
  const end = () => { out += dash && word.length > 1 ? `<span data-own-word>${word}</span>` : word; word = ''; dash = false }
  for (const { raw, html } of list) if (raw.length === 1 && !' \n\t'.includes(raw) || raw.length === 2 && raw[0] !== '\n') { word += html; dash ||= raw === '-' } else { end(); out += html }
  end()
  return out
}
export const shownCode = (text: string) => drawn(shown(text))

const count = (n: number, what: string) => `${n.toLocaleString('en-US')} ${what}${n === 1 ? '' : 's'}`
const ends = (list: Shown[]) => list.reduce((n, { raw }) => n + raw.split('\n').length - 1, 0)
// Lines with nothing on them say how many there are, so that none of what follows is far away.
function marked(text: string): Shown[] {
  return text.split(/((?:^|\n)(?:[ \t]*\n){3,})/).flatMap((part, n, all) => {
    if (n % 2 === 0) return shown(part)
    // The end of the line before it, unless it is the start.
    const first = n > 1 || all[0] ? 1 : 0, blank = part.split('\n').length - 1 - first
    return [...(first ? [{ raw: '\n', html: '\n' }] : []), { raw: '\n'.repeat(blank), html: `<mark>${count(blank, 'blank line')}</mark>\n` }]
  })
}
// A long command shows its start and its end, and says how much is between them.
const MOST = 24, SIDE = 8, ACROSS = 80
function bodyHTML(text: string): string {
  const list = marked(text), rows = [0]
  let across = 0
  list.forEach(({ raw }, i) => { if (raw.startsWith('\n') || ++across === ACROSS) { rows.push(i + 1); across = 0 } })
  if (rows.length <= MOST) return `<pre tabindex="0"><code>${drawn(list)}</code></pre>`
  const from = rows[SIDE], to = rows[rows.length - SIDE], rest = list.slice(from, to), lines = ends(rest)
  return `<pre tabindex="0"><code>${drawn(list.slice(0, from))}<span data-own-rest hidden>${drawn(rest)}</span></code></pre>`
    + `<button type="button" data-own-act="rest" aria-expanded="false">${icon('chev')}Show ${lines ? count(lines, 'more line') : count(rest.length, 'more character')}</button><pre><code>${drawn(list.slice(to))}</code></pre>`
}

export function codeHTML(text: string, language: string, play?: Play): string {
  const lines = text.split('\n').length
  return `<section data-own-code${play ? ` data-own-block="${play.block}" data-own-works="${e(play.folder)}"` : ''} aria-label="${play ? 'Command' : 'Code'}"><div data-own-code-head><span>${e(language)}</span>`
    + (lines > 1 ? `<span data-own-lines>${count(lines, 'line')}</span>` : '')
    + (play ? `<span data-own-place title="Runs in ${e(play.folder)}">${icon('folder')}<span>${e(play.place)}</span></span>` : '')
    // Stop has a place of its own, so a press meant for it can't land on Run.
    + (play ? `<button type="button" data-own-act="halt" aria-label="Stop" title="Stop (⌃C)" hidden>${icon('stop')}</button>` : '')
    // Before Copy, which keeps its place when the message ends and Run comes: a press meant for it can’t run anything.
    + (play ? `<button type="button" data-own-act="run" aria-label="Run" title="Run (⌘↵)">${icon('play')}</button>` : '')
    + `<button type="button" data-own-act="copy" data-text="${e(text)}" aria-label="Copy" title="Copy">${icon('copy')}</button>`
    + `</div>${bodyHTML(text)}`
    + (play ? '<div data-own-run hidden><button type="button" data-own-act="fold" hidden></button><pre data-own-out tabindex="0" aria-label="Output" hidden><code></code></pre>'
      + '<input data-own-type type="text" autocomplete="off" spellcheck="false" hidden><p><span data-own-how role="status"></span><time></time><small></small></p></div>' : '')
    + '</section>'
}

// Lines of output with the terminal's plain codes for weight and its eight colours. Each line stands alone.
export function outputHTML(text: string): string {
  return text.split('\n').map(line => {
    let html = '', codes = ''
    for (const [, code, words] of line.matchAll(/(?:\x1b\[([0-9;]*)m)?([^\x1b]*)/g)) {
      if (code !== undefined) codes = code === '0' ? '' : code
      if (words) html += codes ? `<span data-sgr="${codes.replaceAll(';', ' ')}">${e(words)}</span>` : e(words)
    }
    return html
  }).join('\n')
}
export const FOLDED = 12

export function runTime(ms: number): string {
  const s = ms / 1000
  if (s < 10) return `${Math.max(0.1, Math.round(s * 10) / 10)} s`
  const whole = Math.round(s), min = Math.floor(whole / 60)
  return whole < 60 ? `${whole} s` : min < 60 ? `${min} min ${whole % 60} s` : `${Math.floor(min / 60)} h ${min % 60} min`
}
// How it stands, in its own words, and the time that goes with them.
export function runState(run: OwnRun): { state: 'running' | 'done' | 'failed' | 'stopped' | 'closed'; words: string } {
  if (run.running) return { state: 'running', words: 'Running' }
  if (run.code === undefined) return run.unrun === 'press' ? { state: 'failed', words: 'It didn’t run' } : { state: 'closed', words: run.unrun ? 'Nobody can tell whether it ran' : 'Marlotte closed while it ran, or just before. What it printed was lost, and it may still be running' }
  if (run.unrun === 'closing') return { state: 'closed', words: 'Marlotte closed as it was starting, so it may not have run' }
  if (run.closed) return { state: 'closed', words: run.left ? 'Marlotte closed while it ran' : 'Ended when Marlotte closed' }
  if (run.unrun) return { state: 'failed', words: run.unrun === 'folder' ? 'It didn’t run: your login shell couldn’t get to this folder' : 'It didn’t run: the shell ended before it started' }
  if (run.stopped) return { state: 'stopped', words: 'Stopped after' }
  return run.code ? { state: 'failed', words: `Failed with exit code ${run.code} after` } : { state: 'done', words: 'Finished in' }
}
export const runIcon = { running: 'running', done: 'done', failed: 'refused', stopped: 'stop', closed: 'unknown' } as const
// What may go on. Where Marlotte closed first, that can be the command itself.
export const leftWords = ({ left, closed }: Pick<OwnRun, 'left' | 'closed'>) => !left ? '' : closed ? 'It may still be running' : `${left === 1 ? 'One thing' : left + ' things'} it started couldn’t be ended`
export const askWords = { line: 'Type an answer', maybe: 'If it’s waiting for you, type an answer', secret: 'Type it here. It stays hidden and isn’t recorded', keys: 'Press keys here' }

// What quitting stops, as the quit sheet says it: those of the crew at work, and the commands he ran that still go on.
export function quitting(busy: number, runs: string[]): { count: string; stop: string } {
  const crew = busy && (busy === 1 ? '1 of the crew is busy' : `${busy} of the crew are busy`), them = busy + runs.length === 1 ? 'it' : 'them'
  const ran = runs.length && (runs.length === 1 ? 'command you ran is still going' : `${runs.length} commands you ran are still going`)
  const both = [crew, ran && (runs.length === 1 ? (crew ? 'a ' : 'A ') + ran : ran)].filter(Boolean).join(', and ')
  return { count: both && `${both}. Quitting stops ${them} now${busy ? `; you can resume ${runs.length ? 'the crew' : them} when Marlotte opens again` : ''}.`,
    stop: !both ? 'Quit' : `Stop ${!runs.length ? 'crew' : busy ? 'all' : runs.length > 1 ? 'commands' : 'command'} and quit` }
}
export const runRows = (runs: string[]) => runs.map(x => `<li><code>${shownCode(x.length > 200 ? x.slice(0, 200) + '…' : x)}</code></li>`).join('')
