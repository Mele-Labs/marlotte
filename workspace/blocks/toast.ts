// The one line that says what was just done and takes it back, at the bottom centre of the workspace
// (the owner's ruling, voyage-slice-rulings-2026-12-10). It goes after five seconds, and stays while the
// pointer or the keyboard is on it. Trouble stays until it is over.
// What he changed last, the sidebar's tree or a page of blocks, for ⌘Z to know which to take back.
export const last: { changed?: HTMLElement } = {}

type Act = [name: string, run: () => void, key?: string]
// `back` takes the keyboard when the button it was on goes.
export function toaster(root: HTMLElement, back: () => void) {
  const el = document.createElement('div')
  el.dataset.boardToast = ''
  el.setAttribute('role', 'group')
  el.setAttribute('aria-label', 'Last change')
  let timer = 0, kind = 'done'
  const wait = () => {
    clearTimeout(timer)
    if (kind === 'done') timer = window.setTimeout(() => el.matches(':hover, :focus-within') ? wait() : el.remove(), 5000)
  }
  el.onpointerleave = wait
  return {
    show(words: string, acts: Act[], next = 'done') {
      // What isn't saved is said over what was done, and never the other way.
      if (kind === 'trouble' && el.isConnected && next === 'done') return
      kind = next
      const text = document.createElement('span')
      text.textContent = words
      if (kind === 'trouble') text.setAttribute('role', 'alert')
      el.replaceChildren(text, ...acts.map(([name, run, key]) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = name
        if (key) { const k = document.createElement('kbd'); k.textContent = key; k.setAttribute('aria-hidden', 'true'); b.append(k) }
        b.onclick = () => { el.remove(); run(); if (document.activeElement === document.body) back() }
        return b
      }))
      // There is one of these on screen, whichever part of the app it speaks for.
      if (kind === 'done') for (const other of root.querySelectorAll<HTMLElement>('[data-board-toast]:not([data-trouble])')) if (other !== el) other.remove()
      el.toggleAttribute('data-trouble', kind === 'trouble')
      if (!el.isConnected) root.append(el)
      wait()
    },
    hide(only = 'done') { if (kind === only) { clearTimeout(timer); el.remove(); kind = 'done' } },
  }
}
