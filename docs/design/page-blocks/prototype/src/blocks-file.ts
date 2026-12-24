import { escape as e, icon, type Icon } from '../components/module-menu'
import { face, type CrewRole } from '../components/crew-conversation'
import { codeHTML, count, diff, diffHTML, within, type Row } from './blocks-code'
import { BRANCH, choose, frame, low, since, type Notice, type Part, type Setting } from './blocks-frame'
import { formatted, formattedDiff, isMarkdown, type Around, type Doc } from './blocks-format'
import { ink } from './blocks-ink'
import { port, type Look, type Ref, type Suggestion } from './blocks-port'
import type { FileBlock } from './blocks-source'

// A snippet of a file. It shows the code as it is now. When that is no longer what he wrote about, it
// shows the difference and says so, until he has read it.
export type View = 'code' | 'changes' | 'suggestions'
export type Local = { view?: View; all?: boolean; writing?: boolean; shown?: string; got?: Map<string, string> }
const LONG = 28
const roleMark = (id: string) => face({ name: id, title: named(id) } as CrewRole, 'thread')
const NAMES = { 'first-mate': 'First mate', engineer: 'Engineer', inspector: 'Inspector', 'ux-principal': 'UX Principal', owner: 'You' } as Record<string, string>
const named = (id: string) => NAMES[id] ?? id
const base = (path: string) => path.slice(path.lastIndexOf('/') + 1)
export const refName = (path: string, on: string) => port().refs(path).find(r => r.id === on)?.name ?? on
export const span = (from: number, to: number) => from === to ? `Line ${from}` : `Lines ${from}–${to}`
const code = (html: string, b: FileBlock, more = '') => `<div data-bk-code${b.wrap ? '' : ' data-long tabindex="0" role="region" aria-label="Code"'}${more}>${html}</div>`

// The rows between another branch or an earlier commit and these lines.
function against(b: FileBlock, look: Look): Row[] | undefined {
  const now = port().read(look.path, b.on), was = port().read(look.path, b.against)
  if (now.state !== 'text') return
  return within(diff(was.state === 'text' ? was.lines : [], now.lines), look.from, look.to)
}
// Suggestions that fit in these lines, each set where its old lines are.
export const offered = (b: FileBlock, lines: readonly string[]) => port().suggestions(b.path).filter(s => s.state !== 'declined' && s.state !== 'in' && find(lines, s.was) >= 0)
function find(lines: readonly string[], part: readonly string[]) {
  for (let i = 0; i + part.length <= lines.length; i++) if (part.every((x, n) => lines[i + n] === x)) return i
  return -1
}
const STEPS: Record<string, [Icon, string, string]> = {
  accepted: ['pending', 'attention', 'Accepted. First mate puts it in the plan.'],
  doing: ['running', 'execution', 'Accepted. The Engineer is making it.'],
  made: ['reported', 'coordination', 'Made on charts/wifi-only. It isn’t in main yet.'],
}
// Only the one whose lines are on screen can be answered.
function suggestionHTML(s: Suggestion, shown: boolean, before = '') {
  const step = STEPS[s.state]
  return `<div data-bk-suggestion>${s.by === 'owner' ? '' : roleMark(s.by)}<p><strong>${named(s.by)}</strong> <small>${since(s.at)}</small><span>${e(s.words)}</span>${before ? `<small data-before>${before}</small>` : ''}${step ? `<span data-bk-step data-tone="${step[1]}">${icon(step[0])}${step[2]}</span>` : ''}</p>${!shown ? `<div><button type="button" data-do="see:${s.id}">Show</button></div>` : s.state === 'waiting' ? `<div><button type="button" data-do="no:${s.id}">${s.by === 'owner' ? 'Take back' : 'Decline'}</button>${before ? '' : `<button type="button" data-do="yes:${s.id}" data-primary>${s.by === 'owner' ? 'Send to the crew' : 'Accept'}</button>`}</div>` : ''}</div>`
}

export function drawFile(b: FileBlock, local: Local, wide: boolean): string {
  const look = port().look(b), kept = b.text.split('\n'), refs = port().refs(b.path)
  const path = look.path, here = refs.find(r => r.id === b.on), dir = path.slice(0, path.length - base(path).length)
  const names = (): Part[] => [
    { does: 'open', text: path, html: `<span data-bk-dir>${e(dir)}</span>${e(base(path))}`, label: 'Open ' + path, mark: icon('file') },
    ...(look.state === 'image' || look.state === 'binary' || look.state === 'denied' ? [] : [{ does: 'open', text: span(look.from, look.to), label: span(look.from, look.to) + ', choose others' }]),
    b.fixed ? { does: 'branch', text: 'Fixed at ' + (b.at || 'your copy'), label: 'Fixed at one commit' } : { does: 'branch', text: here?.name ?? b.on, label: 'On ' + (here?.name ?? b.on) + ', choose another', mark: here?.kind === 'worktree' ? icon('folder') : BRANCH }]
  let head = names(), end: Part[] = [], notice: Notice | undefined, body = '', foot = ''
  // A Markdown file reads as a Page does, until he asks for it raw.
  const md = isMarkdown(path) && !b.raw, asked = look.state !== 'away' && look.state !== 'reading'
  const around: Around = { path, acts: true, ...(asked ? { at: b.at && !here || b.fixed ? b.at : b.on } : {}), ...(local.got ? { got: local.got } : {}) }
  const now = (): Doc => { const file = port().read(path, b.on), lines = file.state === 'text' ? file.lines : kept; return { lines, first: 1, from: look.from, to: look.to, whole: true } }
  // The copy in the Page, with the file around it when the Engine still has that commit.
  const copied = (): Doc => {
    const file = asked && b.at ? port().read(b.path, b.at) : undefined
    return file?.state === 'text' && file.lines.slice(b.from - 1, b.to).join('\n') === b.text ? { lines: file.lines, first: 1, from: b.from, to: b.to, whole: true } : { lines: kept, first: b.from, from: b.from, to: b.from + kept.length - 1, inside: b.inside, whole: false }
  }
  const more = (n: number) => `<button type="button" data-do="all">${icon('chevd')}<span>Show ${n} more lines</span></button>`
  const reads = (doc: Doc) => { const { html, left } = formatted(doc, around, local.all ? undefined : LONG); return html + (left ? more(left) : '') }
  const inks = (doc: Doc, of = path) => { const all = ink(of, doc.lines, doc.inside, doc.first); return (n: number) => all[n - doc.first] }
  const plain = (lines: readonly string[], from: number) => {
    const doc = look.state === 'secret' ? { lines, first: from, from, to: from + lines.length - 1, whole: false } : lines === kept ? copied() : now()
    if (md && look.state !== 'secret') return reads(doc)
    const own = inks(doc)
    const cut = !local.all && lines.length > LONG + 6
    return code(codeHTML(cut ? lines.slice(0, LONG) : lines, from, b.numbers, lines.map((_, i) => own(from + i) ?? [])), b) + (cut ? more(lines.length - LONG) : '')
  }
  const before = (rows: Row[]): Doc => {
    const was = port().read(path, b.against), lines = was.state === 'text' ? was.lines : [], at = rows.flatMap(r => r.a ?? [])
    return { lines, first: 1, from: at[0] ?? 1, to: at.at(-1) ?? 0, whole: true }
  }
  const waiting = () => port().suggestions(b.path).filter(s => s.state === 'waiting' && find(kept, s.was) >= 0)
  let old: Suggestion[] = []
  const rowsHTML = (rows: Row[], was: Doc, next = now()) => code(diffHTML(rows, b.numbers, b.side && wide, { was: inks(was), now: inks(next) }), b, b.side && wide ? ' data-side' : '')
  const copy = (words: string, more: string, does: [string, string][], mark: Icon = 'pending', tone: Notice['tone'] = 'attention') => { notice = { tone, mark, text: words, more, does }; body = plain(kept, b.from) }

  if (look.state === 'denied') { notice = { tone: 'attention', mark: 'blocked', text: 'Marlotte can’t read this file', more: 'Its folder isn’t part of this Ship, so nothing was copied.', does: [] } }
  else if (look.state === 'image') { const read = port().read(path, b.on); if (read.state === 'image') { body = `<figure data-bk-image><img src="${e(read.src)}" alt="${e(base(path))}"></figure>`; end = [{ text: read.note, quiet: true }] } }
  else if (look.state === 'binary') { const read = port().read(path, b.on); body = `<p data-bk-say>${read.state === 'binary' ? e(read.note) : ''} This file isn’t text, so it has no lines to show.</p>` }
  else if (look.state === 'secret') {
    const read = port().read(path, b.on)
    notice = { tone: 'muted', mark: 'blocked', text: 'Values are hidden', more: 'This file holds secrets. The Page keeps only its names.', does: [] }
    if (read.state === 'secret') body = plain(read.lines.slice(b.from - 1, b.to), b.from)
  }
  else if (look.state === 'away') copy('The Engine isn’t answering', `This is the copy in the Page, last checked ${low(since(look.read))}.`, [], 'pending', 'muted')
  else if (look.state === 'reading') { body = plain(kept, b.from); end = [{ text: 'Checking', quiet: true }] }
  else if (look.state === 'fixed') body = plain(kept, b.from)
  else if (look.state === 'merged') copy(`${b.on} was merged into ${look.into} and removed`, 'This is the code as you wrote about it.', [['into:' + look.into, 'Follow it in ' + look.into], ['fix', 'Keep this code']])
  else if (look.state === 'unmerged') copy(`${b.on} is gone, and was never merged`, 'This is the code as you wrote about it.', [['branch', 'Choose a branch'], ['fix', 'Keep this code']])
  else if (look.state === 'gone') copy('This code was removed', `${named(look.commit!.by)}, ${low(since(look.commit!.at))}: ${look.commit!.title}.${look.found ? ` The same lines are now in ${look.found.path}.` : ' This is the copy in the Page.'}`,
    [...(look.found ? [['found', 'Follow it there'] as [string, string]] : [['open', 'Choose other lines'] as [string, string]]), ['fix', 'Keep this code']], 'refused')
  else if ('lines' in look) {
    const { lines } = look, changed = look.state === 'changed', offers = offered(b, lines), view: View = local.view ?? b.show
    const change = view === 'changes' ? against(b, look) : undefined, n = change && count(change)
    // Changes always shows what is there now, so its own marks say what is new.
    if (changed && view !== 'changes') {
      const rows = diff(kept, lines).map(r => ({ ...r, ...(r.a ? { a: r.a + b.from - 1 } : {}), ...(r.b ? { b: r.b + look.from - 1 } : {}) }))
      notice = { tone: look.yours ? 'success' : 'attention', mark: look.yours ? 'done' : 'reset', text: look.yours ? 'Changed as you accepted' : 'Changed since you wrote about it', more: `${named(look.commit!.by)}, ${low(since(look.commit!.at))}: ${look.commit!.title}.${look.renamed ? ` The file was ${base(look.renamed)}.`: ''}`, does: [['still', 'My words still fit'], ['fix', 'Keep the old code']] }
      body = md ? formattedDiff(copied(), now(), around) : rowsHTML(rows, copied())
    }
    if (view === 'suggestions' && offers.length) {
      const shown = offers.find(s => s.id === local.shown) ?? offers[0], at = find(lines, shown.was), next = [...lines.slice(0, at), ...shown.now, ...lines.slice(at + shown.was.length)]
      const file = now()
      const then = { ...file, lines: [...file.lines.slice(0, look.from - 1), ...next, ...file.lines.slice(look.to)], to: look.from + next.length - 1 }
      body = md ? formattedDiff(file, then, around) : rowsHTML(diff(lines, next).map(r => ({ ...r, ...(r.a ? { a: r.a + look.from - 1 } : {}), ...(r.b ? { b: r.b + look.from - 1 } : {}) })), file, then)
      foot = offers.map(s => suggestionHTML(s, s === shown)).join('')
    } else if (changed && view !== 'changes') { /* The change is shown. */ }
    else if (change) body = n!.add + n!.del ? md ? formattedDiff(before(change), now(), around) : rowsHTML(change, before(change)) : plain(lines, look.from) + `<p data-bk-say>These lines are the same in ${e(refName(path, b.against))}.</p>`
    else body = plain(lines, look.from)
    if (look.renamed && !changed) notice = { tone: 'muted', mark: 'done', text: `Renamed from ${base(look.renamed)}`, more: 'The code is the same.', does: [['still', 'Use the new name']] }
    if (n && n.add + n.del) end = [{ text: '', html: `<b data-bk-add>+${n.add}</b> <b data-bk-del>−${n.del}</b> against ${e(refName(path, b.against))}`, quiet: true }]
    if ((change && n!.add + n!.del || changed && view !== 'changes' || view === 'suggestions' && offers.length) && wide && !md) end.push({ does: 'side', text: b.side ? 'One column' : 'Side by side' })
    // One he hasn't answered keeps its place, whatever became of the code under it.
    old = changed ? waiting().filter(s => !offers.includes(s)) : []
    if (offers.length) end.push(view === 'suggestions' ? { does: 'view:code', text: offers.length === 1 ? 'Hide suggestion' : 'Hide suggestions' } : { does: 'view:suggestions', text: offers.length === 1 ? '1 suggestion' : offers.length + ' suggestions', mark: icon('note') })
  }
  if (look.state === 'gone' || look.state === 'merged' || look.state === 'unmerged' || look.state === 'fixed') old = waiting()
  if (old.length) {
    const shows = local.view === 'suggestions'
    if (!end.some(x => x.does?.startsWith('view:'))) end.push({ does: shows ? 'view:code' : 'view:suggestions', text: shows ? 'Hide suggestion' + (old.length === 1 ? '' : 's') : old.length === 1 ? '1 suggestion' : old.length + ' suggestions', ...(shows ? {} : { mark: icon('note') }) })
    if (shows) foot += old.map(s => suggestionHTML(s, true, look.state === 'fixed' ? 'Written for the code shown here.' : 'Written for the code before this change.')).join('')
  }
  if (isMarkdown(path) && look.state !== 'denied' && look.state !== 'secret') end.push({ does: 'raw', text: b.raw ? 'Formatted' : 'Raw', label: b.raw ? 'Show it formatted' : 'Show the raw Markdown' })
  if (local.writing && 'lines' in look) {
    head = names()
    end = []
    notice = undefined
    body = `<textarea data-bk-write spellcheck="false" aria-label="The code as you suggest it" rows="${look.lines.length}">${e(look.lines.join('\n'))}</textarea>`
    foot = `<div data-bk-suggestion data-writing><input type="text" data-bk-why placeholder="Why, in a few words" aria-label="Why, in a few words"><div><button type="button" data-do="stop">Cancel</button><button type="button" data-do="offer" data-primary>Suggest</button></div></div>`
  }
  return frame({ head, end, notice, body, foot })
}

const mark = (r: Ref) => r.kind === 'worktree' ? icon('folder') : r.kind === 'commit' ? icon('ring') : BRANCH
export function pickRef(at: Element, path: string, now: string, set: (on: string) => void, commits = false) {
  const refs = port().refs(path), heads = { branch: 'Branches', worktree: 'Worktrees, with what isn’t committed', commit: 'Commits on main' }
  const past: Ref[] = commits ? port().history(path, 'main').map(c => ({ id: c.id, name: c.title, note: `${c.id}, ${low(since(c.at))}`, kind: 'commit' as const })) : []
  choose(at, commits ? 'Compare with' : 'Branch or worktree', word => {
    const all = [...refs, ...past].filter(r => (r.name + r.id).toLowerCase().includes(word.toLowerCase()))
    return all.map((r, i) => ({ name: r.name, hint: r.note, mark: mark(r), on: r.id === now, ...(all[i - 1]?.kind === r.kind ? {} : { head: heads[r.kind] }), run: () => set(r.id) }))
  }, 'Find')
}
// Everything about a snippet that can be set.
export function fileSettings(b: FileBlock, wide: boolean, change: (x: Partial<FileBlock>) => void, again: () => void): Setting[] {
  const look = port().look(b), read = port().read(look.path, b.on), most = read.state === 'text' || read.state === 'secret' ? read.lines.length : b.to
  const lined = read.state === 'text' || read.state === 'secret', written = isMarkdown(b.path) && read.state === 'text', md = written && !b.raw
  return [
    ...(lined ? [{ label: 'Lines', from: look.from, to: look.to, most, set: (from: number, to: number) => change({ from, to }) }] : []),
    { label: 'From', opens: refName(b.path, b.on), mark: port().refs(b.path).find(r => r.id === b.on)?.kind === 'worktree' ? icon('folder') : BRANCH, run: at => pickRef(at, b.path, b.on, on => { change({ on }); again() }) },
    ...(read.state !== 'text' ? [] : [
      { label: 'Show', now: b.show, options: [['code', 'The code'], ['changes', 'What changed']] as [string, string][], set: (v: string) => change({ show: v as 'code' }) },
      ...(written ? [{ label: 'Read it', now: b.raw ? 'raw' : 'md', options: [['md', 'Formatted'], ['raw', 'Raw']] as [string, string][], set: (v: string) => change({ raw: v === 'raw' }) }] : []),
      ...(b.show === 'changes' ? [{ label: 'Against', opens: refName(b.path, b.against), mark: BRANCH, run: (at: HTMLElement) => pickRef(at, b.path, b.against, x => { change({ against: x }); again() }, true) }] : []),
      ...(wide && !md && b.show === 'changes' ? [{ label: 'Layout', now: b.side ? 'side' : 'one', options: [['one', 'One column'], ['side', 'Side by side']] as [string, string][], set: (v: string) => change({ side: v === 'side' }) }] : []),
      { label: 'When it changes', now: b.fixed ? 'fixed' : 'live', options: [['live', 'Follow the code'], ['fixed', 'Keep this one']] as [string, string][], set: (v: string) => change({ fixed: v === 'fixed' }) }]),
    ...(lined && !md ? [{ label: 'Line numbers', on: b.numbers, set: (numbers: boolean) => change({ numbers }) }, { label: 'Wrap long lines', on: b.wrap, set: (wrap: boolean) => change({ wrap }) }] : []),
  ]
}
