// The commands in one conversation (browser/own-session.ts): which has been played, drawing each in its block, and the
// presses and keys that play, answer and stop it. command.ts draws one.
import { released } from './released'
import { copyText, openRest, paintRun, time, typedKey } from './command'
import { icon, type OwnRun } from '../components/command'
import type { OwnItem, OwnPage } from '../components/own-session'

export type PlaysHost = {
  el: HTMLElement
  items: Map<string, OwnItem>
  rows: Map<string, HTMLElement>
  opened: Set<string>
  shown(): boolean
  watch(block?: HTMLElement): void
  near(at: Element): void
  act(request: { action: string; [more: string]: unknown }): Promise<unknown>
}

export function ownPlays({ el, items, rows, opened, shown, watch, near, act }: PlaysHost) {
  const feedback = el.querySelector<HTMLElement>('[data-own-feedback]')!, unread = el.querySelector<HTMLElement>('[data-own-unread]')!
  // The last time each command was played, by the message it is in. A run is drawn in that command's block.
  const runs = new Map<string, OwnRun>(), runKey = (of: string, block: number) => `${of} ${block}`
  let ticking: ReturnType<typeof setInterval> | undefined
  const blocks = (row: HTMLElement) => {
    const i = items.get(row.dataset.id!)
    return i?.kind !== 'role' ? [] : [...row.querySelectorAll<HTMLElement>('[data-own-block]')].flatMap(block => { const run = runs.get(runKey(i.kept ?? i.id, Number(block.dataset.ownBlock))); return run ? [{ block, run }] : [] })
  }
  const paint = (row: HTMLElement) => { for (const { block, run } of blocks(row)) paintRun(block, run, { open: opened.has(run.id) }) }
  // A long command that was opened stays open.
  const restKey = (id: string, b: Element) => `${id} rest ${[...b.closest('[data-id]')!.querySelectorAll('[data-own-code]')].indexOf(b.closest('[data-own-code]')!)}`
  function tick() {
    const on = [...runs.values()].some(run => run.running)
    if (on) ticking ??= setInterval(() => { if (shown()) for (const row of rows.values()) for (const { block, run } of blocks(row)) if (run.running) time(block, run) }, 1000)
    else { clearInterval(ticking); ticking = undefined }
  }
  const playing = (block: HTMLElement) => { const i = items.get(block.closest<HTMLElement>('[data-id]')!.dataset.id!); return i?.kind === 'role' ? runs.get(runKey(i.kept ?? i.id, Number(block.dataset.ownBlock))) : undefined }
  async function play(block: HTMLElement) {
    const button = block.querySelector<HTMLButtonElement>('[data-own-act=run]')
    if (!button || button.ariaBusy === 'true' || playing(block)?.running) return
    button.ariaBusy = 'true'
    const { title, ariaLabel, innerHTML } = button
    const slow = setTimeout(() => { button.dataset.starting = ''; button.innerHTML = icon('running') + 'Starting'; button.ariaLabel = button.title = 'Starting' }, 300)
    watch(block)
    await act({ action: 'run', id: block.closest<HTMLElement>('[data-id]')!.dataset.id!, block: Number(block.dataset.ownBlock), folder: block.dataset.ownWorks })
    clearTimeout(slow)
    delete button.dataset.starting
    button.innerHTML = innerHTML
    // One that runs has said so there by now.
    if (button.title === 'Starting') Object.assign(button, { title, ariaLabel })
    button.ariaBusy = null
  }
  function take(i: OwnRun) {
    const key = runKey(i.of, i.block), was = runs.get(key)
    if (!was || was.id === i.id || was.at <= i.at) runs.set(key, i)
  }
  // Said once, for all of them.
  function say(page: Pick<OwnPage, 'order' | 'title'>) {
    const ran = page.order.map(id => items.get(id)).some(i => i?.kind === 'run' && i.unsent && !i.running)
    unread.textContent = ran ? `${page.title} reads what you ran with your next message.` : ''
  }
  // One of its messages was drawn again.
  function drawn(id: string, row: HTMLElement) {
    for (const b of row.querySelectorAll<HTMLElement>('[data-own-act=rest]')) if (opened.has(restKey(id, b))) openRest(b)
    paint(row)
  }
  // Brings one that runs into view, with the keyboard on what stops it.
  function to(id: string) {
    const block = [...rows.values()].flatMap(blocks).find(b => b.run.id === id)?.block
    if (!block) return
    near(block)
    const halt = block.querySelector<HTMLElement>('[data-own-act=halt]:not([hidden])')
    if (!halt) return
    // A press with the mouse shows no ring by itself.
    halt.dataset.arrived = ''
    halt.onblur = () => { if (document.activeElement !== halt) delete halt.dataset.arrived }
    halt.focus({ preventScroll: true })
  }
  // Whether that key was for a command.
  function key(ev: KeyboardEvent): boolean {
    const field = ev.target as HTMLInputElement, block = field.closest<HTMLElement>('[data-own-block]'), run = block && playing(block)
    if (!block || ev.isComposing) return false
    const name = field.dataset.ownType === 'keys' && typedKey(ev)
    if (ev.key === 'Enter' && ev.metaKey) { if (!ev.repeat && !run?.running) void play(block) }
    else if (ev.key === 'c' && ev.ctrlKey && run?.running) void act({ action: 'halt', id: run.id })
    else if (name && run) void act({ action: 'type', id: run.id, text: '', key: name, asks: 'keys' })
    else if (field.dataset.ownType && ev.key === 'Enter' && run) { const text = field.value; field.value = ''; void act({ action: 'type', id: run.id, text, asks: field.dataset.ownType }) }
    else return false
    ev.preventDefault()
    return true
  }
  function press(ev: MouseEvent, b: HTMLElement, id?: string): boolean {
    const action = b.dataset.ownAct!, block = b.closest<HTMLElement>('[data-own-block]'), run = block && playing(block)
    if (action === 'copy') {
      const ok = copyText(b.dataset.text!)
      b.innerHTML = icon(ok ? 'check' : 'copy')
      feedback.textContent = ok ? 'Copied' : 'It couldn’t be copied. Select it and press ⌘C.'
      if (ok) setTimeout(async () => { await released(); b.innerHTML = icon('copy'); if (feedback.textContent === 'Copied') feedback.textContent = '' }, 1500)
      return true
    }
    // The second press of a double click isn't another run.
    if (action === 'run' && block) { if (ev.detail < 2) void play(block); return true }
    if (action === 'halt' && run) { void act({ action, id: run.id }); return true }
    if (action === 'fold' && block && run) { watch(block); opened.has(run.id) ? opened.delete(run.id) : opened.add(run.id); paintRun(block, run, { open: opened.has(run.id) }); return true }
    if (action === 'rest' && id) { opened.add(restKey(id, b)); if (block) watch(block); openRest(b); return true }
    return false
  }
  return { to, take, paint, tick, say, drawn, key, press }
}
