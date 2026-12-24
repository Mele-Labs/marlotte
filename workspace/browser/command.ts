// Draws how a played command stands, in its block (components/command.ts), and passes on what is typed to it.
import { askWords, FOLDED, icon, leftWords, outputHTML, runIcon, runState, runTime, type OwnRun } from '../components/command'

const put = (el: HTMLElement, html: string) => { if (el.dataset.drawn === html) return false; el.dataset.drawn = html; el.innerHTML = html; return true }

export const restOn = (block: HTMLElement) => block.querySelector('pre')!.focus({ preventScroll: true })
// ---- What is typed on an answer line goes there or nowhere ----
// Drawing the page again can take the line away as the owner types a password, in more ways than one could
// list. So this looks at the keyboard and not at the causes: unless the owner left the line, no code moves
// it to where it would be typed out or sent, and the keys of the next moment go nowhere.
export const ANSWER = '[data-own-type], [data-own-reason], [data-own-other]'
const MOMENT = 1000
let line: HTMLInputElement | undefined, left = false, lost = false, until = 0, home: { id?: string; block?: string } = {}
// The runs whose answer was cut short, or that asked for something hidden and haven't had it. However long
// he stops in the middle of it, nothing else they ask takes the keyboard by itself.
const unanswered = new Set<string>()
const hushed = () => performance.now() < until
const hush = () => { until = performance.now() + MOMENT }
// Half an answer is no use once its other half is gone.
const lose = (from: HTMLInputElement) => { lost = true; if (from.value && from.dataset.run) unanswered.add(from.dataset.run); from.value = ''; hush() }
function enter(to: HTMLInputElement) {
  line = to
  left = lost = false
  home = { id: to.closest<HTMLElement>('[data-id]')?.dataset.id, block: to.closest<HTMLElement>('[data-own-block]')?.dataset.ownBlock }
}
// One that goes elsewhere, and not one for the words themselves.
const shortcut = (ev: KeyboardEvent) => ev.metaKey && !/^(Meta|Enter|[acvxz])$/i.test(ev.key)
// Its own command takes no typing. That can have been drawn again too, or be gone.
function calm() {
  const block = home.block !== undefined ? [...document.querySelectorAll<HTMLElement>('[data-own-block]')].find(b => b.dataset.ownBlock === home.block && b.closest<HTMLElement>('[data-id]')?.dataset.id === home.id && b.checkVisibility()) : undefined
  if (block) { if (document.activeElement !== block.querySelector('pre')) restOn(block) } else (document.activeElement as HTMLElement | null)?.blur()
}
window.addEventListener('pointerdown', ev => { if (ev.isTrusted && ev.target !== line) { left = true; until = 0 } }, true)
window.addEventListener('focusin', ev => {
  const to = ev.target as HTMLElement
  if (to.matches?.(ANSWER)) return enter(to as HTMLInputElement)
  if (!line) return
  // A screen reader can move it too, so this holds for the moment and no longer.
  if (left || lost && !hushed()) { line = undefined; return }
  if (!lost) lose(line)
  calm()
}, true)
window.addEventListener('keydown', ev => {
  if (!ev.isTrusted) return
  const on = document.activeElement as HTMLInputElement | null
  if (on !== line && on?.matches(ANSWER) && !on.disabled) enter(on)
  if (!line) return
  if (on === line && !line.disabled) {
    if (ev.key === 'Enter' && line.dataset.run) unanswered.delete(line.dataset.run)
    left = ev.key === 'Tab' || ev.key === 'Escape' || shortcut(ev) || ev.key === 'Enter' && line.dataset.ownType !== 'keys'
    return
  }
  if (left || shortcut(ev)) { line = undefined; until = 0; return }
  if (!lost) lose(line)
  if (!hushed()) { line = undefined; return }
  hush()
  ev.preventDefault()
  ev.stopImmediatePropagation()
  calm()
}, true)

export function paintRun(block: HTMLElement, run: OwnRun, { open }: { open: boolean }) {
  const get = <T extends HTMLElement>(s: string) => block.querySelector<T>(s)!
  const host = get('[data-own-run]'), out = get('[data-own-out]'), fold = get<HTMLButtonElement>('[data-own-act=fold]'), type = get<HTMLInputElement>('[data-own-type]'),
    button = get('[data-own-act=run]'), halt = get('[data-own-act=halt]'), at = document.activeElement
  // The command itself: a key pressed late does nothing there.
  const rest = () => restOn(block)
  host.hidden = false
  const { state, words } = runState(run), lines = (run.output ?? '').split('\n'), long = lines.length > FOLDED
  host.dataset.state = state
  if (!run.running && at === halt) rest()
  halt.hidden = !run.running
  // Its first moment (settles.ts) is over once it runs, and is left alone until then.
  if (run.running) { button.setAttribute('aria-disabled', 'true'); button.removeAttribute('data-settling') }
  else if (!button.hasAttribute('data-settling')) button.removeAttribute('aria-disabled')
  button.setAttribute('aria-label', 'Run again')
  button.title = run.running ? 'Running' : 'Run again (⌘↵)'
  out.hidden = !run.output
  // Folded, it stays at its end, which is where the news is, however it wraps.
  out.toggleAttribute('data-end', !open)
  const low = out.scrollTop + out.clientHeight >= out.scrollHeight - 24
  if (put(out.querySelector('code')!, outputHTML((long && !open ? lines.slice(-FOLDED) : lines).join('\n'))) && open && run.running && low) out.scrollTop = out.scrollHeight
  fold.hidden = !long
  if (long) {
    fold.setAttribute('aria-expanded', String(open))
    put(fold, `${icon('chev')}${open ? 'Show the last lines' : run.dropped ? `Show the first and last lines, ${run.dropped} left out` : `Show all ${lines.length.toLocaleString('en-US')} lines`}`)
  }
  const asks = run.running ? run.asks : undefined, here = block.contains(at), was = type.dataset.ownType, asked = `${asks ?? ''} ${run.sure ?? ''}`
  if (type.dataset.asked !== asked) {
    type.dataset.asked = asked
    type.dataset.run = run.id
    // What was being typed was an answer to that question and no other.
    if (at === type && was !== asks) { if (line === type && !left && !lost) lose(type); rest() }
    if ((was ?? '') !== (asks ?? '')) type.value = ''
    type.dataset.ownType = asks ?? ''
    type.type = asks === 'secret' ? 'password' : 'text'
    type.disabled = !asks
    type.placeholder = asks ? askWords[asks === 'line' && !run.sure ? 'maybe' : asks] : ''
    type.setAttribute('aria-label', type.placeholder)
    if (asks) type.hidden = false
    // The owner is on this command and it asks them something, so the answer is typed without reaching for it.
    // Never from Stop, nor after an answer was cut short.
    if (asks && run.sure && here && at !== halt && !unanswered.has(run.id)) { type.focus({ preventScroll: true }); enter(type) }
    if (asks === 'secret') unanswered.add(run.id)
  }
  // Once it has asked, the room for an answer stays until it ends, so nothing moves.
  if (!run.running) type.hidden = true
  put(get('[data-own-how]'), icon(runIcon[state]) + words)
  time(block, run)
  get('p > small').textContent = run.left ? leftWords(run.left) : ''
}
// The middle of a long command, put back where it was.
export function openRest(button: HTMLElement) {
  const first = button.previousElementSibling as HTMLElement, last = button.nextElementSibling!, rest = first.querySelector<HTMLElement>('[data-own-rest]')!, on = button === document.activeElement
  rest.replaceWith(...rest.childNodes)
  first.firstElementChild!.append(...last.firstElementChild!.childNodes)
  last.remove()
  button.remove()
  if (on) first.focus({ preventScroll: true })
}
export function time(block: HTMLElement, run: OwnRun) {
  const t = block.querySelector('time')!, ms = run.running ? Date.now() - Date.parse(run.at) : run.closed || run.unrun ? undefined : run.ms
  const words = ms === undefined ? '' : run.running && ms < 1000 ? '' : runTime(run.running ? Math.floor(ms / 1000) * 1000 : ms)
  if (t.textContent !== words) t.textContent = words
}

// The key as the command is to have it: a letter, a control key, or its name.
export function typedKey(ev: KeyboardEvent): string | undefined {
  if (ev.metaKey || ev.altKey || ev.isComposing) return
  if (ev.ctrlKey) return /^[a-z]$/i.test(ev.key) ? String.fromCharCode(ev.key.toUpperCase().charCodeAt(0) - 64) : undefined
  return ev.key.length === 1 || ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Backspace'].includes(ev.key) ? ev.key : undefined
}
// The exact text, whatever the block shows in place of a character that can't be seen.
export function copyText(text: string): boolean {
  let ok = false
  const give = (ev: ClipboardEvent) => { ev.clipboardData!.setData('text/plain', text); ev.preventDefault(); ev.stopPropagation(); ok = true }
  document.addEventListener('copy', give, true)
  try { document.execCommand('copy') } finally { document.removeEventListener('copy', give, true) }
  return ok
}
