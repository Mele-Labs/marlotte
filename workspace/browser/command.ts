// Draws how a played command stands, in its block (components/command.ts), and passes on what is typed to it.
import { askWords, FOLDED, icon, outputHTML, runIcon, runState, runTime, type OwnRun } from '../components/command'

const put = (el: HTMLElement, html: string) => { if (el.dataset.drawn === html) return false; el.dataset.drawn = html; el.innerHTML = html; return true }

export function paintRun(block: HTMLElement, run: OwnRun, { title, open }: { title: string; open: boolean }) {
  const get = <T extends HTMLElement>(s: string) => block.querySelector<T>(s)!
  const host = get('[data-own-run]'), out = get('[data-own-out]'), fold = get<HTMLButtonElement>('[data-own-act=fold]'), type = get<HTMLInputElement>('[data-own-type]'),
    button = get<HTMLButtonElement>('[data-own-act=run], [data-own-act=halt]')
  host.hidden = false
  const { state, words } = runState(run), lines = (run.output ?? '').split('\n'), long = lines.length > FOLDED
  host.dataset.state = state
  // One button, in one place, so the keyboard stays on it.
  const act = run.running ? 'halt' : 'run', label = run.running ? 'Stop' : 'Run again'
  if (button.dataset.ownAct !== act || button.getAttribute('aria-label') !== label) {
    button.dataset.ownAct = act
    button.setAttribute('aria-label', label)
    button.title = run.running ? 'Stop (⌃C)' : 'Run again (⌘↵)'
    button.innerHTML = icon(run.running ? 'stop' : 'play')
  }
  out.hidden = !run.output
  const low = out.scrollTop + out.clientHeight >= out.scrollHeight - 24
  // Folded, it shows its end, which is where the news is.
  if (put(out, outputHTML((long && !open ? lines.slice(-FOLDED) : lines).join('\n'))) && run.running && low) out.scrollTop = out.scrollHeight
  fold.hidden = !long
  if (long) {
    fold.setAttribute('aria-expanded', String(open))
    put(fold, `${icon('chev')}${open ? 'Show the last lines' : `Show all ${lines.length.toLocaleString('en-US')} lines`}`)
  }
  const asks = run.running ? run.asks : undefined, here = block.contains(document.activeElement)
  if (asks !== type.dataset.ownType) {
    type.value = ''
    type.dataset.ownType = asks ?? ''
    type.type = asks === 'secret' ? 'password' : 'text'
    type.placeholder = asks ? askWords[asks] : ''
    type.setAttribute('aria-label', asks ? askWords[asks] : '')
  }
  type.hidden = !asks
  // The owner is on this command, so the answer is typed without reaching for it.
  if (asks && here && document.activeElement !== type) type.focus({ preventScroll: true })
  if (!asks && here && !block.contains(document.activeElement)) button.focus({ preventScroll: true })
  put(get('[data-own-how]'), icon(runIcon[state]) + words)
  time(block, run)
  get('p > small').textContent = run.unsent && !run.running ? `${title} reads this with your next message.` : ''
}
export function time(block: HTMLElement, run: OwnRun) {
  const t = block.querySelector('time')!, ms = run.running ? Date.now() - Date.parse(run.at) : run.closed ? undefined : run.ms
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
