import { escape } from '../design/ui'
import type { World } from './life'

// The app's lantern light: how a Voyage stands, what a crew member is doing, what is loading and what is on
// its way. Each function gives an empty, decorative host, and the words beside it say the same thing.
// browser/life.ts draws the lantern in it, in the world it belongs to, and moves it.

/** `off` hasn't started or isn't running. `lit` is there with nothing under way, so it casts no glow. `held` is put on hold. */
export type Lamp = 'off' | 'lit' | 'go' | 'wait' | 'held' | 'block' | 'review' | 'done' | 'think' | 'read' | 'write' | 'run' | 'send' | 'hand' | 'report'
/** Which of the Motion settings stops it. */
type Group = 'underway' | 'atwork' | 'sending'
const host = (state: Lamp, group: Group, of = '') => `<span data-lamp="${state}" data-lamp-of="${escape(of)}" data-moves="${group}" aria-hidden="true"></span>`
/** How a Voyage stands, in the world it was given. */
export const voyageLamp = (state: Lamp, slug = '') => host(state, 'underway', slug)
/** What a crew member is doing, in the Ship's world. `turn` is `on` during a turn, and `done` where the last one ended whole. */
export const crewLamp = (state: Lamp, who = '', turn?: 'on' | 'done') => host(state, state === 'send' || state === 'hand' || state === 'report' ? 'sending' : 'atwork')
  .replace('></span>', (who ? ` data-lamp-who="${escape(who)}"` : '') + (turn ? ` data-lamp-turn="${turn}"` : '') + '></span>')
/** Lines that lamplight passes over until what they stand for is read. It shows no share of the way. */
export const loading = () => '<div data-lamp-load data-moves="loading" aria-hidden="true"></div>'

/** What a crew member does with a tool. A Lookout's reading is a review. */
export function toolLamp(name: string, role = ''): Lamp {
  if (/^(Read|Grep|Glob|WebSearch|WebFetch|ToolSearch)$|_read$|__(voyages|pages|reports|quiz_answers)$/.test(name)) return role === 'lookout' ? 'review' : 'read'
  if (/^(Edit|MultiEdit|Write|NotebookEdit)$|__(voyage_(create|brief|plan|step|handoff)|page_(make|save))$/.test(name)) return 'write'
  if (name === 'Bash') return 'run'
  if (name === 'Task' || name === 'Agent') return 'hand'
  return /__(voyage_report|report_reply)$/.test(name) ? 'report' : 'think'
}

// ---- The drawings. Colours are classes, so a theme or a state changes them and nothing is drawn again.
const svg = (art: string) => `<svg viewBox="0 0 32 32" focusable="false">${art}</svg>`
const line = (d: string, w: number, more = '') => `<path class="frame-line" d="${d}" stroke-width="${w}"${more}/>`
const GLASS: Record<World, string> = {
  nautical: 'M10.5 10H21.5V23.5H10.5Z', space: 'M8 16.5A8 8 0 1 0 24 16.5A8 8 0 1 0 8 16.5Z', forest: 'M8.5 12H23.5C24 19 20 24.5 16 28C12 24.5 8 19 8.5 12Z' }
// What hangs behind the glass, and what holds it.
const FRAME: Record<World, [string, string]> = {
  nautical: ['<circle class="frame-line" cx="16" cy="4.5" r="2.5" stroke-width="1.8"/>',
    '<path class="frame" d="M9 10.5L12.5 6.5H19.5L23 10.5ZM8.5 23H23.5V25.8Q23.5 27 22.3 27H9.7Q8.5 27 8.5 25.8Z"/>' + line('M10.7 10V23.5M21.3 10V23.5', 1.7)],
  space: [line('M16 9V4.5M3.5 20.5C2 16.5 10 11 18 9.3C24 8 29.5 8.7 29.5 11.5', 2.1) + '<circle class="frame" cx="16" cy="3.6" r="1.8"/>',
    line(GLASS.space, 1.7) + line('M3.5 20.5C5.5 24.5 15 23.5 21.5 20C26.5 17.3 30 14 29.5 11.5', 2.2)],
  forest: [line('M16 7C16 4.5 17 3 19 2', 2.4),
    line(GLASS.forest, 1.5) + '<path class="frame" d="M6 13.5C5.5 8 10 5.8 16 5.8C22 5.8 26.5 8 26 13.5Q21 12 16 12Q11 12 6 13.5Z"/>'] }
const FLAME = '<path class="flame" d="M16 22.5C12 20.5 13 16.5 16 12.5C19 16.5 20 20.5 16 22.5Z"/>'
const MARK: Partial<Record<Lamp, string>> = {
  wait: '<path class="mark" d="M16 11V17.5" stroke-width="3.6"/><path class="mark" d="M16 22.3V22.4" stroke-width="3.9"/>',
  done: '<path class="mark" d="M11.8 17L15 20.3L20.7 13.2" stroke-width="2.9"/>',
  held: '<path class="mark" d="M13.9 14V20M18.1 14V20" stroke-width="2"/>',
  block: '<path class="mark" d="M12 17H20" stroke-width="3.3"/>' }
const lantern = (state: Lamp, world: World) => {
  const [back, front] = FRAME[world], mark = MARK[state]
  return svg(`${back}<path class="glass" d="${GLASS[world]}"/>${mark || state === 'off' ? '' : FLAME}${front}${mark ?? ''}`)
}
const bars = (at: number[][]) => `<svg viewBox="0 0 32 32" focusable="false">${at.map(([y, w]) => `<rect class="words" y="${y}" width="${w}" height="3.6" rx="1.8"/>`).join('')}</svg>`
const LINES = [[7, 30], [15, 22], [23, 27]]
// What the light falls on, beside the lantern.
const WORK: Partial<Record<Lamp, string>> = {
  read: `<b data-lines>${bars(LINES)}${LINES.map(([y], i) => `<i data-pass="${i + 1}" data-loop="lamp-read-${i + 1}" data-y="${y}"></i>`).join('')}</b>`,
  write: `<b data-lines>${bars(LINES.slice(0, 2))}<i data-pen data-loop="lamp-pen"></i></b>`,
  run: `<b data-lines><svg viewBox="0 0 32 32" focusable="false"><path class="prompt" d="M4 9L12 16L4 23" stroke-width="3.4"/></svg><i data-cursor data-loop="lamp-morse"></i></b>` }
const SPARK = [0, 1, 2, 3].map(n => `<i data-spark="${n}" data-loop="lamp-fly-${n}"></i>`).join('')

/** A lantern's own markup. */
export function lampArt(state: Lamp, world: World): string {
  if (state === 'send' || state === 'hand' || state === 'report') return `<b data-flight>${SPARK}</b>`
  const lit = state !== 'off' && state !== 'lit' && state !== 'held' && state !== 'block'
  const sway = state === 'go' || state === 'read' || state === 'write' ? 'lamp-sway' : ''
  const glow = state === 'wait' ? 'lamp-call' : state === 'run' ? 'lamp-morse' : state === 'think' ? 'lamp-breathe' : lit && state !== 'done' ? 'lamp-glow' : ''
  const loop = (name: string) => name && ` data-loop="${name}"`
  return (lit ? `<i data-halo${loop(glow)}></i>` : '') + (state === 'review' ? '<i data-beam data-loop="lamp-beam"></i>' : '')
    + `<b data-lantern${loop(sway)}>${lantern(state, world)}</b>`
    + (state === 'think' ? '<i data-ember data-loop="lamp-ember-1"></i><i data-ember data-loop="lamp-ember-2"></i>' : '') + (WORK[state] ?? '')
}
// Each world lights what is loading its own way: a lantern's swing, two stars in orbit, three fireflies.
const POOLS: Record<World, string[]> = { nautical: ['swing'], space: ['orbit-1', 'orbit-2'], forest: ['firefly-1', 'firefly-2', 'firefly-3'] }
export function loadingArt(world: World): string {
  const lines = '<u></u><u></u><u></u><u></u>'
  return `<span data-lamp="load">${`<i data-halo data-loop="lamp-glow"></i><b data-lantern${world === 'space' ? '' : ' data-loop="lamp-swing"'}>${lantern('go', world)}</b>`}</span><div data-lit><div>${lines}</div>`
    + POOLS[world].map(p => `<div data-pool="${p}" data-loop="${p}"><div data-loop="${p}-back">${lines}</div>${world === 'nautical' ? '' : '<i></i>'}</div>`).join('') + '</div>'
}

// ---- The loops: seconds, and how the piece stands at each share of them (browser/life.ts). An em is the lantern's height.
export const wave = (t: number, turns = 1) => Math.sin(t * turns * 2 * Math.PI)
/** A gesture: 0 at rest, eased to 1 over the share `slow` of the loop, held, and back. */
export function turn(t: number, slow: number, held: number) {
  const x = t < slow ? t / slow : t < slow + held ? 1 : t < slow * 2 + held ? 1 - (t - slow - held) / slow : 0
  return x * x * (3 - 2 * x)
}
export type Loops = Record<string, [number, (t: number) => Keyframe]>
const at = (t: number, start: number, slow: number, held: number) => turn((t - start + 1) % 1, slow, held)
const fade = (t: number) => Math.sin(Math.PI * t)
const pass = (n: number) => (t: number): Keyframe => { const u = Math.min(1, Math.max(0, t * 3 - n)); return { transform: `translateX(${-.5 + u * 1.5}em)`, opacity: u > 0 && u < 1 ? 1 : 0 } }
const fly = (n: number) => (t: number): Keyframe => {
  const u = Math.min(1, Math.max(0, (t - n * .035) / .62)), k = u * u * (3 - 2 * u)
  return { transform: `translate(${k * 2.1}em, ${-Math.sin(k * Math.PI) * .42}em) scale(${1 - n * .2})`, opacity: u > 0 && u < 1 ? Math.min(1, fade(u) * 3) * (1 - n * .24) : 0 }
}
const pools: Record<string, [number, (t: number) => [number, number]]> = {
  swing: [7.4, t => [5.6 + wave(t, 2) * 5, 1.7 + wave(t) * .9]],
  'orbit-1': [5, t => [5.6 + wave(t + .25) * 5, 1.9 + wave(t) * 1.3]],
  'orbit-2': [5, t => [5.6 - wave(t + .25) * 5, 1.9 - wave(t) * 1.3]],
  'firefly-1': [9, t => [2.6 + wave(t) * 1.9, 1.6 + wave(t, 2) * 1.1]],
  'firefly-2': [11, t => [6 + wave(t + .3, 2) * 1.7, 2.3 + wave(t) * 1.2]],
  'firefly-3': [8, t => [9.3 - wave(t) * 1.8, 1.7 + wave(t + .2, 2) * 1.1]] }
// How each of the crew moves at their work. Everyone else tilts their head at it.
const heads: Record<string, [number, (t: number) => [number, number?, number?]]> = {
  'first-mate': [7.2, t => [wave(t) * 3 - 1, 0, wave(t, 2) * .5]],
  'navigator': [5.4, t => [1.5 + wave(t) * 2.6, wave(t) * 1.1, .6 + wave(t, 2) * .4]],
  lookout: [6.8, t => [wave(t) * 5]],
  engineer: [3.2, t => [wave(t) * 1.2, 0, turn(t * 2 % 1, .16, .02) * 1.8]],
  carpenter: [2.8, t => [wave(t) * 1.6, wave(t) * 1.4]],
  bosun: [5, t => [turn(t, .22, .2) * 4, 0, turn(t, .22, .2)]],
  quartermaster: [6, t => [t < .72 ? Math.floor(t / .18) * 1.6 - 2.4 + turn(t % .18 / .18, .3, .4) * 1.6 : 2.4 - turn((t - .72) / .56, .5, 0) * 4.8]],
  surveyor: [6.4, t => [turn(t, .1, .36) * -4.5, turn(t, .1, .36) * -1]],
  other: [6.4, t => [turn(t, .1, .34) * 4.5]],
}
export const lampLoops: Loops = {
  ...Object.fromEntries(Object.entries(heads).map(([who, [s, f]]) => ['head-' + who, [s, (t: number) => { const [a, x = 0, y = 0] = f(t); return { transform: `translate(${x}%, ${y}%) rotate(${a}deg)` } }]])),
  blink: [6, t => ({ opacity: (t > .3 && t < .325) || (t > .8 && t < .825) ? 1 : 0, easing: 'step-end' })],
  'ear-1': [6.8, t => ({ transform: `rotate(${wave(t + .06) * 3}deg)` })],
  'ear-2': [6.8, t => ({ transform: `rotate(${wave(t + .1) * 3 - turn((t * 2 + .4) % 1, .04, .02) * 7}deg)` })],
  'lamp-sway': [3.4, t => ({ transform: `rotate(${wave(t) * 8}deg)` })],
  'lamp-swing': [3.7, t => ({ transform: `rotate(${wave(t) * -11}deg)` })],
  'lamp-glow': [4.2, t => ({ opacity: .82 + wave(t, 2) * .1 + wave(t, 5) * .07 })],
  'lamp-breathe': [4, t => ({ opacity: .62 + wave(t) * .3 })],
  'lamp-call': [3.6, t => { const k = Math.max(at(t, .05, .045, .05), at(t, .24, .045, .07)); return { opacity: .4 + k * .6, transform: `scale(${.86 + k * .24})` } }],
  'lamp-beam': [4.2, t => ({ transform: `rotate(${wave(t) * 30}deg)` })],
  'lamp-morse': [2.4, t => ({ opacity: [[0, .07], [.14, .21], [.28, .5], [.6, .67]].some(([a, b]) => t >= a && t < b) ? 1 : .22 })],
  ...Object.fromEntries([1, 2].map(n => ['lamp-ember-' + n, [3.2, (t: number) => { const u = (t + n / 2) % 1; return { transform: `translate(${wave(u) * .1}em, ${-u * .25}em) scale(${.5 + u * .6})`, opacity: fade(u) } }]])),
  ...Object.fromEntries([1, 2, 3].map(n => ['lamp-read-' + n, [2.7, pass(n - 1)]])),
  // It writes a line, then the next. There is no last line to reach.
  'lamp-pen': [2.6, t => { const u = t * 2 % 1; return { transform: `translate(${u * .85}em, ${(t < .5 ? 0 : .25) + wave(t, 12) * .02}em)`, opacity: Math.min(1, fade(u) * 4) } }],
  ...Object.fromEntries([0, 1, 2, 3].map(n => ['lamp-fly-' + n, [2.2, fly(n)]])),
  ...Object.fromEntries(Object.entries(pools).flatMap(([name, [s, p]]) => [[name, [s, (t: number) => ({ transform: `translate(${p(t)[0]}em, ${p(t)[1]}em)` })]],
    [name + '-back', [s, (t: number) => ({ transform: `translate(${-p(t)[0]}em, ${-p(t)[1]}em)` })]]])),
}

export { rig } from '../design/scenery/rig'
