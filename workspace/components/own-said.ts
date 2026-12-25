// A message the owner sent, with nobody else's words among theirs. Main tells the parts apart (desktop/marks.cjs).
import { escape as e, icon, unmarked, worded } from '../design/ui'
import { face, onlyVoyageWords, type CrewRole } from './crew-conversation'
import { ownWords, plainWords } from './markdown'

// What the owner has open beside the conversation. First mate is told its name and id.
// A Voyage not recorded yet is a 'New Voyage': its id is the Mission it goes in, or 'ship', and its name the owner's own or UNNAMED.
export const UNNAMED = 'Untitled'
export type OwnAbout = { kind: 'New Voyage' | 'Mission' | 'Voyage' | 'Page' | 'Decision' | 'Result'; id: string; name: string; passage?: OwnPassage }
// What he picked in a Page, as he saw it: whole blocks, or only some `words` in them. `blocks` are the Engine's ids for
// them at `revision`, and `count` is how many there are before new ones have theirs. `behind` says the Page has changes that aren't saved.
export type OwnPassage = { text: string; blocks: string[]; count?: number; words?: true; revision?: number; behind?: true }
// What stands beside the conversation. `save` puts what the owner has written there in the Engine first, and says
// what it is called there, if it is there, and whether the Engine's is `behind`. `key` is the same before and after.
// `gone` is what he picked, taken out of the Page since.
export type OwnOpen = OwnAbout & { key?: string; gone?: boolean; save?(): Promise<{ about?: OwnAbout; behind: boolean }> }
// `by` is the crew member who said it, and `quote` what it is. `unpressed` is recorded in the owner's name with no press here.
export type OwnPart = { text: string; by?: string; quote?: string; unpressed?: true }
// A passage as it reads, without the marks it is saved with. Read in full, paragraphs stand apart, and the items of a
// list and the lines of code or a table stay close.
function read(text: string, apart = false): string {
  let code = false, was = false, out = ''
  for (const line of text.split('\n')) {
    const fence = /^\s*(?:```|~~~)/.test(line), close = code || fence || /^\s*(?:[-*+]|\d+[.)])\s|^\s*\||^[ \t]+\S/.test(line)
    if (fence) code = !code
    const words = plainWords(line.replace(/^\s*(?:[-*+>]|\d+[.)])\s+(?:\[[ x]\]\s+)?/i, ''))
    if (!words || /^-+$/.test(words)) continue
    out += (out ? apart && !(close && was) ? '\n\n' : '\n' : '') + words
    was = close
  }
  return out
}

const many = (p?: OwnPassage) => { const n = p && !p.words ? p.count ?? p.blocks.length : 0; return n > 1 ? `<span>· ${n} blocks</span>` : '' }
// `alone` is a command, which takes nothing with it.
export const ownAboutHTML = (a: OwnOpen, remove = false, alone = '') => `<span data-about${a.passage || a.gone || alone ? ' data-passage' : ''}><span>${e(a.kind)}${a.kind === 'New Voyage' && a.name === UNNAMED ? '' : ` <b>${e(unmarked(a.name))}</b>`}${many(a.passage)}</span>${a.passage ? `<q>${e(read(a.passage.text))}</q>` : a.gone ? '<small>What you selected is gone</small>' : ''}${alone ? `<small>${e(alone)} goes without this</small>` : ''}${remove ? `<button type="button" data-own-act="about" aria-label="${a.passage || a.gone ? 'Remove what you selected' : `Don’t mention ${e(unmarked(a.name))}`}">${icon('close')}</button>` : ''}</span>`
// What it was about, and the way there. What was selected in it stands with the owner's words.
export function aboutHTML(about?: OwnAbout): string {
  if (!about) return ''
  const { passage, ...a } = about
  return ['Page', 'Voyage'].includes(a.kind) ? `<button type="button" data-own-about-link data-in-app="marlotte:${a.kind.toLowerCase()}/${e(a.id)}">${ownAboutHTML(a)}</button>` : ownAboutHTML(a)
}

// All of a long one is a press away (browser/long-quotes.ts).
const words = (text: string) => `<blockquote>${e(text)}</blockquote><button type="button" data-own-whole hidden>Show all${icon('chev')}</button>`
// What isn't the owner's is one line that says whose or what it is, and opens.
const line = (key: string | number, mark: string, whose: string, text: string, open: boolean) =>
  `<details data-own-quote="${key}"${open ? ' open' : ''}><summary>${mark}<span data-own-whose><span>${e(whose)}</span>${open ? '' : `<small>${e(text.split('\n')[0]!)}</small>`}</span>${icon('chev')}</summary>${open ? `${words(text)}` : ''}</details>`
const crew = (by: string) => face({ name: by.toLowerCase().replaceAll(' ', '-'), title: by, status: 'idle', running: false, busy: false, thread: [] } as unknown as CrewRole, 'thread')

// What Marlotte writes above their answer names the step or question, in the crew's words (desktop/rulings.cjs). The rest is theirs.
const HEAD = /^I (?:accepted a result|sent back a result|answered a question)\.\n\nVoyage: .*\n(?:Step|Question): .*/
const theirs = (text: string) => { const head = HEAD.exec(text)?.[0] ?? ''; return worded(head) + ownWords(text.slice(head.length)) }

// What is recorded in the owner's name without their press always stands open. A message that can't be told apart says
// who made it. What they selected in a Page comes after their words.
export function said(i: { id: string; text: string; parts?: OwnPart[]; unsplit?: boolean; about?: OwnAbout }, isOpen: (id: string) => boolean): string {
  const picked = i.about?.passage, n = picked && !picked.words ? picked.count ?? picked.blocks.length : 0
  if (!i.parts && !i.unsplit && !picked) return theirs(i.text)
  const parts: OwnPart[] = i.parts ?? [{ text: i.text }]
  return `<div data-own-parts>${i.unsplit ? '<small>Put together by Marlotte</small>' : ''}${parts.map((p, n) => {
    if (p.unpressed) return `<div data-own-quote="${n}">${words(p.text)}<small>Recorded under your name, not pressed here</small></div>`
    return p.by || p.quote ? line(n, p.by ? crew(p.by) : '', p.by ? `${p.by}’s answer` : p.quote!, p.text, isOpen(`${i.id} ${n}`)) : `<p>${theirs(p.text)}</p>`
  }).join('')}${picked ? line('about', icon('page'), n > 1 ? `${n} blocks you selected` : 'What you selected', read(picked.text, true), isOpen(`${i.id} about`)) : ''}</div>`
}
// Words put in the box for them go above those already there, and in place of the app's start with nothing after it.
export const boxWith = (text: string, was: string) => was.includes(text) ? was : [text, onlyVoyageWords(was) ? '' : was].filter(Boolean).join('\n')

// Why a press did nothing, by the word main refuses it with.
export const refusals: Record<string, string> = { project: 'Choose this Ship’s folder first.', unkept: 'Marlotte couldn’t write that down on this Mac, so nothing changed.', unwritten: 'It didn’t run. Marlotte couldn’t write that down on this Mac.', unsaved: 'Not sent: Marlotte couldn’t write it down on this Mac. Your words are still here.', busy: 'Stop the current turn first.', state: 'That’s no longer waiting.', changed: 'This request changed before your answer, so nothing was answered. Look at it again.', missing: 'Show the rest first.', cancelled: '', 'no-folder': 'It didn’t run: the folder it works in isn’t there.', gone: 'It didn’t run: the folder it showed isn’t there any more. It now shows where it would run.', moved: 'It didn’t run: that isn’t the folder it works in any more. It now shows which one is.', 'prompt-gone': 'Not sent: the command had stopped asking.', unrecorded: 'It didn’t run: Marlotte’s Engine isn’t answering, so it couldn’t be recorded. Try again in a moment.' }
