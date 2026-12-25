// The one line that says what was just done and takes it back, at the bottom centre of the workspace
// (the owner's ruling, voyage-slice-rulings-2026-12-10). It goes after five seconds, and stays while the
// pointer or the keyboard is on it. Trouble stays until it is over.

// What it stands above at the foot of the page, such as Home's message box. It is set on the line alone: on the root, which
// everything inherits from, each change would restyle the whole page.
let foot = '0px'
export function standOn(root: HTMLElement, height: number) {
  foot = height + 'px'
  for (const el of root.querySelectorAll<HTMLElement>('[data-board-toast]')) el.style.setProperty('--board-foot', foot)
}

// How much of the page's foot the line takes while it's there, so what was just added can stand clear of it.
export function toastOver(root: HTMLElement): number {
  const el = root.querySelector<HTMLElement>('[data-board-toast]')
  return el ? el.offsetHeight + 2 * parseFloat(getComputedStyle(el).getPropertyValue('--talk-space-24')) : 0
}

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
      el.style.setProperty('--board-foot', foot)
      if (!el.isConnected) root.append(el)
      wait()
    },
    hide(only = 'done') { if (kind === only) { clearTimeout(timer); el.remove(); kind = 'done' } },
  }
}
