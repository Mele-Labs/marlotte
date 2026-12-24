// A code block in a crew member's message. One marked as a shell command can be played, and holds how that
// went: the output as it comes, a line to answer on when it asks, and how it ended. Main holds the text,
// runs it and says what happened (desktop/command-run.cjs). This only draws it.
import { escape as e, icon } from '../design/ui'
export { icon }

export type OwnRun = { id: string; at: string; rev: number; kind: 'run'; of: string; block: number; folder: string; command: string; output?: string
  running?: boolean; asks?: 'line' | 'secret' | 'keys'; code?: number; ms?: number; stopped?: boolean; closed?: boolean; unsent?: boolean }
export type Play = { block: number; folder: string; place: string }

// What can't be seen, or looks like a letter it isn't, is shown by its number.
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Zs}\p{DI}]/u, LOOKALIKE = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}！-～]/u
export function shownCode(text: string): string {
  return text.replace(/[^\s]+|\s/gu, word => {
    const mixed = /[A-Za-z]/.test(word)
    return [...word].map(c => ' \n\t'.includes(c) || !(UNSEEN.test(c) || c.codePointAt(0) === 0x2800 || mixed && LOOKALIKE.test(c)) ? e(c)
      : `<mark title="${LOOKALIKE.test(c) ? 'Not the letter it looks like' : 'A character you can’t see'}">${LOOKALIKE.test(c) ? e(c) : ''}U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}</mark>`).join('')
  })
}

export function codeHTML(text: string, language: string, play?: Play): string {
  return `<section data-own-code${play ? ` data-own-block="${play.block}"` : ''} aria-label="${play ? 'Command' : 'Code'}"><div data-own-code-head><span>${e(language)}</span>`
    + (play ? `<span data-own-place title="Runs in ${e(play.folder)}">${icon('folder')}<span>${e(play.place)}</span></span>` : '')
    + `<button type="button" data-own-act="copy" data-text="${e(text)}" aria-label="Copy" title="Copy">${icon('copy')}</button>`
    + (play ? `<button type="button" data-own-act="run" aria-label="Run" title="Run (⌘↵)">${icon('play')}</button>` : '')
    + `</div><pre tabindex="0"><code>${shownCode(text)}</code></pre>`
    + (play ? '<div data-own-run hidden><button type="button" data-own-act="fold" hidden></button><pre data-own-out tabindex="0" aria-label="Output" hidden></pre>'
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
  if (run.closed || run.code === undefined) return { state: 'closed', words: 'Ended when Marlotte closed' }
  if (run.stopped) return { state: 'stopped', words: 'Stopped after' }
  return run.code ? { state: 'failed', words: `Failed with exit code ${run.code} after` } : { state: 'done', words: 'Finished in' }
}
export const runIcon = { running: 'running', done: 'done', failed: 'refused', stopped: 'stop', closed: 'unknown' } as const
export const askWords = { line: 'Type an answer', secret: 'Type it here. It stays hidden and isn’t recorded', keys: 'Press keys here' }
