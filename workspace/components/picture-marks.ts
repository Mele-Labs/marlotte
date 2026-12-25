import { escape as e, icon } from '../design/ui'
import { face } from './crew-conversation'

// A point on a picture, from 0 to 1 across and down it.
export type Point = [x: number, y: number]
export type Line = Point[]

// Where marks are, in words: for whoever can't see them, and for the crew. The picture is thought of as three by three.
const NAMED = [['top left', 'top', 'top right'], ['left', 'middle', 'right'], ['bottom left', 'bottom', 'bottom right']]
export function placesOf(lines: readonly Line[]): string[] {
  const third = (n: number) => Math.min(2, Math.max(0, Math.floor(n * 3))), mid = (all: number[]) => (Math.min(...all) + Math.max(...all)) / 2
  return [...new Set(lines.map(l => NAMED[third(mid(l.map(p => p[1])))][third(mid(l.map(p => p[0])))]))]
}
const SAID = /, marked ([a-z, ]+)$/
export const isMarked = (name: string) => SAID.test(name)
export const plainName = (name: string) => name.replace(SAID, '')
// The marked picture's name. One that was marked before keeps the places it had.
export function markedName(name: string, lines: readonly Line[]): string {
  const all = new Set([...(SAID.exec(name)?.[1].split(', ') ?? []), ...placesOf(lines)])
  return `${plainName(name).slice(0, 160)}, marked ${[...all].join(', ')}`
}

const tool = (what: string, words: string) => `<button type="button" data-mark-act="${what}">${words}</button>`
// One picture, large, with a line to whoever it goes to. Undo and Clear take the place of the hint once there is a mark.
export const pictureHTML = (to: { name: string; title: string }, send: string) => `<header><button type="button" data-mark-act="back" aria-label="Back" title="Back">${icon('back')}</button>`
  + `<p data-mark-hint>${icon('pencil')}Draw on the picture</p><div data-mark-tools hidden>${tool('undo', 'Undo')}${tool('clear', 'Clear')}</div></header>`
  + `<div data-mark-stage><canvas role="img"></canvas></div>`
  + `<form><p data-mark-says role="status"></p><div data-mark-line>${face({ name: to.name, title: to.title, status: 'idle', running: false, thread: [] }, 'thread')}`
  + `<textarea rows="1" aria-label="Message to ${e(to.title)}" placeholder="Tell ${e(to.title)} about it"></textarea><button type="submit" class="primary" aria-label="${e(send)}" title="${e(send)}">${icon('send')}</button></div>`
  + '<p class="visually-hidden" data-mark-count role="status"></p></form>'
