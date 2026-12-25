// A turn's work as it is drawn: one card at the foot while it goes on, beside the ship it belongs to, one quiet line for
// each part of it that is over, and one line for all of it once it is done (docs/design/tool-calls/README.md). It is drawn
// from what each action was and from no agent's name. What moves in it is in browser/ship-card.ts.
import { escape as e, icon } from '../design/ui'
import { actionOf, askedOf, isHelper, kindOf, lampFor, markHTML, plain as bare, saysHTML, standing, stateOf, wholeOf } from './actions'
import { crewLamp, type Lamp } from './lamp'
import { plainWords } from './markdown'
import { behind, type OwnPage, type OwnTool } from './own-session'
import { diff, pre } from './tool-text'
import { actions, contents, failures, files, filesOf, seems, some, stretches, type Part, type Seems, type Spell } from './turn-work'
import { clock } from './waits'
import { when } from './when'

type Where = Pick<OwnPage, 'folder' | 'project'>
// `open` is whether the owner opened what goes by that name, `inner` what a helper did, `called` what a Page is called.
export type Draw = { page: Where; open(key: string): boolean; inner(i: OwnTool): readonly OwnTool[]; called(i: OwnTool): string | undefined }
const chev = icon('chev'), ms = (at?: string) => at ? Date.parse(at) : NaN

// ---- How long ----
const took = (t: number) => t < 1000 || !Number.isFinite(t) ? '' : t < 60_000 ? `${Math.floor(t / 1000)} s` : clock(t)
export const ago = (t: number) => { const s = Math.max(0, Math.floor(t / 1000)); return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor(s / 60) % 60} min` }
const long = (i: OwnTool) => ms(i.ended) - ms(i.at)
const span = (all: readonly OwnTool[]) => Math.max(...all.map(i => isHelper(i) ? ms(i.at) : ms(i.ended ?? i.at))) - ms(all[0].at)

// A number stays on the line of what it counts.
const whole = (s: string) => s.replace(/(\d) (?=[a-zA-Z])/g, '$1' + String.fromCharCode(160))

// ---- One thing it did ----
const sum = (d: string, sign: string) => d.split('\n').filter(l => l.startsWith(sign)).length
const diffs = (all: readonly OwnTool[]) => all.flatMap(i => { const a = actionOf(i); return a.kind === 'edit' ? a.files.map(f => f.diff ?? '') : [] }).join('\n')
const delta = (all: readonly OwnTool[]) => { const d = diffs(all); return d.trim() ? `<small data-delta>+${sum(d, '+')} −${sum(d, '-')}</small>` : '' }
// An action that came with no name of a tool is shown by what it was.
function bodyOf(i: OwnTool, inner: string): string {
  if (i.name) return behind(i, inner)
  const a = actionOf(i), out = i.output ? pre(i.output, i.error ? 'Error' : 'Output') : ''
  return a.kind === 'run' ? pre(a.command, 'Command') + out : a.kind === 'edit' ? diff(diffs([i])) + (i.error ? out : '') : a.kind === 'helper' ? pre(a.asked, 'Asked') + (inner ? `<ol data-own-inner>${inner}</ol>` : '') + out : out
}
const FELL: Partial<Record<Seems, string>> = { mended: 'Failed, then worked', shut: 'Didn’t work' }
export function rowHTML(i: OwnTool, key: string, d: Draw, cut = false): string {
  const s = stateOf(i, cut), is = seems(i, cut), a = actionOf(i), named = i.card?.title || !d.called(i) ? i : { ...i, card: { voyage: '', state: 'open' as const, title: d.called(i) } }
  const says = saysHTML(named, d.page, s), told = is === 'mended' ? FELL.mended : is === 'shut' ? standing(i, s) && FELL.shut : standing(i, s), open = d.open(key)
  const line = `<span data-did-mark>${markHTML(i, s, d.page)}</span><span data-did-words title="${e(wholeOf(i) || bare(says))}">${says}</span>${s === 'ok' && a.kind === 'edit' ? delta([i]) : ''}${told ? `<small data-say="${is}">${told}</small>` : ''}${isHelper(i) && d.inner(i).length ? `<small>${actions(d.inner(i).length)}</small>` : ''}<time>${took(long(i))}</time>`
  const li = (html: string) => `<li data-own-item="tool" data-id="${e(key)}" data-is="${is}"${s === 'run' ? ' data-running' : ''}>${html}</li>`
  // Marlotte's own say all there is to say on the line.
  if ((a.kind === 'ours' || a.kind === 'other' && !i.output) && !i.error) return li(`<p data-own-line>${line}</p>`)
  return li(`<details${open ? ' open' : ''}><summary>${line}${chev}</summary>${open ? `<div>${bodyOf(i, rowsHTML(d.inner(i), key, d, cut))}</div>` : ''}</details>`)
}
// A stretch of looking around is one line. What changed something, or didn't work, always has its own.
function rowsHTML(all: readonly OwnTool[], key: string, d: Draw, cut: boolean, gather = true): string {
  const runs: Array<{ quiet: boolean; all: OwnTool[] }> = []
  for (const i of all) {
    const quiet = gather && ['read', 'search'].includes(actionOf(i).kind) && stateOf(i) === 'ok', last = runs.at(-1)
    if (quiet && last?.quiet) last.all.push(i); else runs.push({ quiet, all: [i] })
  }
  const one = (i: OwnTool) => rowHTML(i, `${key}/${i.id}`, d, cut)
  return runs.map(r => {
    if (r.all.length < 3) return r.all.map(one).join('')
    const id = `${key}/r-${r.all[0].id}`, open = d.open(id)
    return `<li data-own-item="tool" data-id="${e(id)}"><details${open ? ' open' : ''}><summary><span data-did-mark>${icon('file')}</span><span data-did-words>${contents(r.all, 2)}</span>${chev}</summary>${open ? `<ol data-work-list>${r.all.map(one).join('')}</ol>` : ''}</details></li>`
  }).join('')
}
// What went wrong in it, each kind in its own words.
function troubles(all: readonly OwnTool[], cut: boolean): string {
  const n = (is: Seems, test: (i: OwnTool) => boolean = () => true) => all.filter(i => seems(i, cut) === is && test(i)).length, open = (i: OwnTool) => ['read', 'web'].includes(kindOf(i))
  const say = (n: number, words: string, is = '') => n ? `<small${is && ` data-say="${is}"`}>${n} ${words}</small>` : ''
  return say(n('fail'), 'failed', 'fail') + say(n('mended'), 'failed, then worked') + say(n('shut', open), 'didn’t open') + say(n('shut', i => !open(i)), 'didn’t work') + say(n('refused'), 'not allowed') + say(n('unknown'), 'unknown', 'unknown') + say(n('cut'), 'cut off')
}

// ---- A part of it that is over ----
const headOf = (p: Part) => p.said ? plainWords(p.said.text) : ''
export function partHTML(p: Part, tools: readonly OwnTool[], d: Draw, cut: boolean): string {
  const said = headOf(p), open = d.open(p.id), bad = troubles(tools, cut)
  return `<li data-own-item="work" data-id="${e(p.id)}" data-did-part><details${open ? ' open' : ''}><summary><span data-did-line>${said ? `<span data-did-words>${e(said)}</span>` : ''}<span data-did-rest><span><span data-did-does>${contents(tools, said || bad ? 2 : 3)}</span>${bad}</span><small>${took(span(tools))}</small></span></span>${chev}</summary>${open ? grouped(tools, p.id, d, cut, false) : ''}</details></li>`
}
// Without words to part it by, a long one is parted by what happened in it.
function grouped(all: readonly OwnTool[], key: string, d: Draw, cut: boolean, on: boolean): string {
  const its = stretches(all)
  if (all.length <= 25 || its.length < 2) return `<ol data-work-list>${rowsHTML(all, key, d, cut, !on)}</ol>`
  return `<ul data-work-groups>${its.map((g, n) => groupHTML({ key: `${key}/s-${g[0].id}`, all: g, said: '' }, d, cut, on && n === its.length - 1)).join('')}</ul>`
}
type Group = { key: string; all: readonly OwnTool[]; said: string }
function groupHTML(g: Group, d: Draw, cut: boolean, on: boolean): string {
  const open = d.open(g.key), does = contents(g.all, g.said ? 2 : 3)
  return `<li data-did-group data-id="${e(g.key)}"><details${open ? ' open' : ''}><summary><span data-did-words>${g.said ? `${e(g.said)} <span data-did-does>${does}</span>` : does}</span>${troubles(g.all, cut)}<time>${whole(when(g.all[0].at))}</time>${chev}</summary>${open ? `<ol data-work-list>${rowsHTML(g.all, g.key, d, cut, !on)}</ol>` : ''}</details></li>`
}
// Every part, in the order it was said. The newest one is what is opened first.
export function groupsOf(s: Spell, all: readonly OwnTool[]): Group[] {
  const by = new Map(all.map(i => [i.id, i])), key = (id: string) => `${s.id}/g-${id}`
  return s.parts.flatMap(p => {
    const its = p.tools.map(i => by.get(i.id) ?? i), said = headOf(p), parted = said || its.length <= 25 ? [its] : stretches(its)
    return parted.filter(x => x.length).map(x => ({ key: key(x[0].id), all: x, said }))
  })
}
function allHTML(s: Spell, all: readonly OwnTool[], d: Draw): string {
  const groups = groupsOf(s, all), done = filesOf(all), key = `${s.id}/files`, open = d.open(key)
  return `<div data-work-all><ul data-work-groups>${groups.map((g, n) => groupHTML(g, d, s.cut, s.on && n === groups.length - 1)).join('')}</ul>${done.length && !s.on ? `<div data-own-files data-id="${e(key)}"><details${open ? ' open' : ''}><summary><span data-did-mark>${icon('pen')}</span><span data-did-words>Changed ${some(files(done), 'file')}</span>${delta(done)}${chev}</summary>${open ? `<ol data-work-list>${done.map(i => rowHTML(i, `${key}/${i.id}`, d)).join('')}</ol>` : ''}</details></div>` : ''}</div>`
}

// ---- All of it ----
// The count is the whole turn's, with what failed in it and was never put right as a button of its own. Opened, everything
// is under it.
function footHTML(s: Spell, all: readonly OwnTool[], words: string, d: Draw): string {
  const bad = failures(all).length, open = d.open(s.id)
  return `<div data-ship-foot><button type="button" data-work-count aria-expanded="${open}"><span>${words}</span>${chev}</button>${bad ? `<button type="button" data-work-bad aria-label="${bad} failed. Go to ${bad > 1 ? 'the next one' : 'it'}">${bad} failed</button>` : ''}</div>${open ? allHTML(s, all, d) : ''}`
}
export function doneHTML(s: Spell, all: readonly OwnTool[], d: Draw): string {
  const mine = files(all), theirs = files(s.inner), n = (is: Seems) => all.filter(i => seems(i, s.cut) === is).length
  const words = [s.cut ? 'Stopped' : '', `${actions(all.length)}${s.inner.length ? `, and ${s.inner.length} by helpers` : ''}${ms(s.to) - ms(s.from) >= 1000 ? `, ${clock(ms(s.to) - ms(s.from))}` : ''}`, mine || theirs ? `Changed ${some(mine, 'file')}${theirs ? `, and ${theirs} by helpers` : ''}` : '', n('refused') ? `${n('refused')} not allowed` : '', n('unknown') ? `${n('unknown')} unknown` : ''].filter(Boolean).join('. ')
  return `<li data-own-item="work" data-id="${e(s.id)}" data-did-done>${footHTML(s, all, whole(words), d)}</li>`
}

// ---- While it goes on ----
// After this long with no word from the session, it says so. It never says stuck: a command's output comes only at its end.
export const QUIET = 300_000
const SOON = 10_000
// `heard` is the last word from the session, and `doing` what it says it is on where that is no action yet. `brief` is while
// a card in sight says the rest.
// `over` is a turn that ended with the pointer or the keyboard on the card, which stays until they leave it. `room` is how
// many of its helpers fit, and `held` the order they keep while the pointer is among them.
export type Live = { now: number; heard?: string; doing?: string; brief?: boolean; stopping?: boolean; over?: boolean; room?: (n: number) => Fit; held?: readonly string[] }
export function nowOfTurn(s: Spell, all: readonly OwnTool[], d: Draw, l: Live): { lamp: Lamp; html: string } {
  const part = s.parts.at(-1)!, ask = [...all, ...s.inner].reverse().find(i => stateOf(i) === 'wait'), own = all.filter(i => !isHelper(i)), on = [...own].reverse().find(i => i.running), helpers = all.filter(i => isHelper(i) && i.running)
  const heard = Math.max(ms(l.heard) || 0, ...all.map(i => ms(i.ended ?? i.at))), late = !l.over && l.now - heard >= QUIET, news = late ? `. Nothing new since ${whole(when(new Date(heard).toISOString()))}` : ''
  const say = (words: string, state: string, past = false, target?: OwnTool, trouble = false) => `<button type="button" data-work-go="${e(target?.id ?? '')}"${target ? '' : ' aria-disabled="true"'} title="${e(target && wholeOf(target) || bare(words))}"><span${past ? ' data-past' : ''}>${words}</span><small data-ship-state${late ? ' data-late' : ''}${trouble ? ' data-say="fail"' : ''}>${state}</small></button>`
  if (l.over) { const i = own.at(-1) ?? all.at(-1)!, st = stateOf(i, s.cut); return { lamp: s.cut ? 'off' : 'done', html: say(saysHTML(i, d.page, st), standing(i, st), true, i) } }
  if (ask) return { lamp: 'wait', html: say(saysHTML(ask, d.page, 'wait'), '<span data-say="wait">Waiting on you</span>', false, ask) }
  if (on) { const t = l.now - ms(on.at), ran = kindOf(on) === 'run'; return { lamp: lampFor(on), html: say(saysHTML(on, d.page, 'run'), [late ? 'Still running' : ran ? 'Running' : '', t >= 1000 ? ago(t) : ''].filter(Boolean).join(', ') + news, false, on) } }
  if (helpers.length) return { lamp: 'go', html: say(`Waiting for ${some(helpers.length, 'helper')}`, ago(l.now - Math.min(...helpers.map(i => ms(i.at)))) + news, false, helpers.at(-1)) }
  const last = part.tools.map(i => all.find(x => x.id === i.id)!).reverse().find(i => !isHelper(i)), since = Math.max(...all.map(i => ms(i.ended ?? i.at)))
  const lamp: Lamp = l.doing === 'Writing to you' ? 'write' : 'think', quiet = l.now - since
  // Just after a message, before the next action, there is only what it is on.
  if (!last || l.doing && l.doing !== 'Thinking') return { lamp, html: say(e(l.doing ?? 'Thinking'), quiet >= SOON ? ago(quiet) + news : '', true) }
  const st = stateOf(last), ended = standing(last, st) || (st === 'ok' && kindOf(last) === 'run' ? 'Finished' : '')
  return { lamp, html: say(saysHTML(last, d.page, st), [ended && `<span${st === 'fail' ? ' data-say="fail"' : ''}>${ended}</span>`, quiet >= SOON ? `Thinking, ${ago(quiet)}` : ''].filter(Boolean).join('. ') + news, true, last) }
}
export function sceneHTML(s: Spell, all: readonly OwnTool[], d: Draw, l: Live): string {
  const said = headOf(s.parts.at(-1)!) || 'Working', now = nowOfTurn(s, all, d, l)
  return `<div data-ship-scene><div data-ship-picture data-of="${e(s.about ?? '')}"></div><span data-ship-lantern>${crewLamp(now.lamp)}</span><div data-ship-text><div data-ship-head><strong title="${e(said)}">${e(l.stopping ? 'Stopping' : said)}</strong><time>${clock((l.over ? ms(s.to) : l.now) - ms(s.from))}</time></div>${now.html}</div></div>`
}
export function liveHTML(s: Spell, all: readonly OwnTool[], d: Draw, l: Live): string {
  const crew = crewOf(s, all, d, l), place = (h: Hand) => { const n = l.held!.indexOf(h.id); return n < 0 ? crew.length : n }
  if (l.held) crew.sort((a, b) => place(a) - place(b))
  return `<li data-own-item="work" data-id="${e(s.id)}" data-on aria-live="off"${l.brief ? ' data-brief' : ''}>${l.brief ? '' : sceneHTML(s, all, d, l)}${footHTML(s, all, actions(all.length), d)}${l.over ? '' : crewHTML(crew, l.room?.(crew.length) ?? { room: crew.length, tight: false, wide: true }, l.now)}</li>`
}

// ---- Its helpers at work, on one row however many they are ----
// Who waits for the owner is first, then what failed, then who has been quiet, then the rest in the order they were sent.
export type Hand = { id: string; name: string; rank: 0 | 1 | 2 | 3; since: number; at: number; n: number; does: string; words: string; go: string; order: number }
export function crewOf(s: Spell, all: readonly OwnTool[], d: Draw, l: Live): Hand[] {
  const heard = ms(l.heard) || 0
  return [...all, ...s.inner].filter(i => isHelper(i) && stateOf(i) === 'run').map(i => {
    const its = d.inner(i).filter(x => !isHelper(x)), last = its.at(-1), asks = its.find(x => stateOf(x) === 'wait'), bad = failures(its).at(-1), news = Math.max(ms(i.at), ...its.map(x => ms(x.ended ?? x.at)))
    // With nothing of its own read here, the session's last word is all that is known.
    const quiet = l.now - (its.length ? news : Math.max(news, heard)) >= QUIET, rank = asks ? 0 : bad ? 1 : quiet ? 2 : 3, does = e(askedOf(i))
    const words = asks ? 'Waiting on you' : bad ? 'Failed' : quiet ? 'Nothing new' : 'Helper'
    return { id: i.id, name: 'Helper', rank, since: asks ? ms(asks.at) : bad ? ms(bad.ended ?? bad.at) : quiet ? news : ms(i.at), at: ms(last?.at ?? i.at), n: its.length, does, words, go: (asks ?? bad ?? i).id, order: ms(i.at) } satisfies Hand
  }).sort((a, b) => a.rank - b.rank || (a.rank === 3 ? a.order - b.order : a.since - b.since))
}
// How many fit with their words. `tight` is where not even two do: the pictures stay, and the newest thing any of them did.
export type Fit = { room: number; tight: boolean; wide: boolean }
export function fitOf(n: number, width: number, em: number): Fit {
  const wide = width >= em * 37
  // Room for how it stands and since when, whole. Where there is little, without the picture.
  const one = em * (wide ? 12 : 10.4)
  if (n <= 5 && n * one <= width) return { room: n, tight: false, wide }
  // Beside those that fit it says how many more there are, in fewer words where there is little room.
  const room = Math.min(5, Math.floor((width - 28 - em * (wide ? 6 : 4)) / one)), tight = room < Math.min(n, 2)
  return { room: tight ? Math.max(1, Math.floor((width - em * 10) / 38)) : room, tight, wide }
}
export function crewHTML(all: readonly Hand[], f: Fit, now: number): string {
  if (!all.length) return ''
  const shown = all.slice(0, f.room), rest = all.slice(f.room), n = (r: number, say: string) => { const k = rest.filter(h => h.rank === r).length; return k ? `, ${k} ${say}` : '' }, also = n(0, 'waiting on you') + n(1, 'failed') + n(2, 'quiet')
  const hand = (h: Hand) => { const how = h.rank === 1 ? ' data-say="fail"' : h.rank < 3 ? ' data-say="wait"' : ''
    return `<button type="button" data-ship-hand data-id="hand-${e(h.id)}" data-n="${h.n}" data-work-go="${e(h.go)}" aria-label="${e(`${h.name}: ${bare(h.does)}${h.rank < 3 ? `. ${bare(h.words)}` : ''}`)}" title="${e(bare(h.does))}">${icon('person')}<span><b>${h.does || h.name}</b><span${how}>${h.words}, ${ago(now - h.since)}</span></span></button>` }
  const newest = all[0].rank < 3 ? all[0] : all.reduce((a, b) => b.at > a.at ? b : a)
  const more = rest.length ? `<button type="button" data-ship-more data-id="hands-more" data-work-open aria-label="${rest.length} more${also || ' at work'}"${also ? ' data-trouble' : ''}>${f.tight ? `+${rest.length}` : also ? `${rest.length} more${also}` : f.wide ? `${rest.length} more at work` : `${rest.length} more`}</button>` : ''
  return `<div data-ship-crew${f.tight ? ' data-ship-tight' : ''}${f.wide ? '' : ' data-ship-narrow'}>${shown.map(hand).join('')}${more}${f.tight ? `<button type="button" data-ship-told data-id="hands-told" data-work-go="${e(newest.go)}">${newest.rank < 3 ? `${newest.words}: ` : ''}<b>${newest.does || newest.name}</b>${newest.rank < 3 ? '' : ` ${newest.words}`}</button>` : ''}</div>`
}
