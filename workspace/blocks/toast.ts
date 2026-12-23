// The one line that says what was just done and takes it back. It stands in the window's bar, or under
// the page when the bar is narrow, so it covers nothing. It goes after five seconds, or when the pointer
// or the keyboard leaves it. Trouble stays until it is over.
type Act = [name: string, run: () => void, key?: string]
// `back` takes the keyboard when the button it was on goes.
export function toaster(root: HTMLElement, back: () => void) {
  const el = document.createElement('div')
  el.dataset.boardToast = ''
  el.setAttribute('role', 'group')
  el.setAttribute('aria-label', 'Last change')
  let timer = 0, kind = 'done'
  const narrow = matchMedia('(max-width: 47.99em)')
  const stand = () => narrow.matches ? root.append(el) : root.querySelector('header [data-do=settings]')!.before(el)
  narrow.addEventListener('change', () => { if (el.isConnected) stand() })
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
      if (!el.isConnected) stand()
      wait()
    },
    hide(only = 'done') { if (kind === only) { clearTimeout(timer); el.remove(); kind = 'done' } },
  }
}
