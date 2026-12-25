import type { Kind } from '../block'

export const said = {
  loading: 'Looking for First mate',
  none: 'First mate isn’t running in this Ship yet.',
  beside: 'First mate is beside this Voyage.',
  apart: 'First mate is in the title bar.',
  unreachable: 'The Engine isn’t answering, so this conversation can’t be shown.',
}

// The one conversation with First mate: the same one as on their page, with the same words in its box.
// It can only be in one place, so it leaves here while it is open there and comes back with the Voyage.
export const conversation: Kind = {
  kind: 'conversation', name: 'First mate conversation', icon: 'conversation',
  width: 5, height: { least: 280, first: 440 }, fills: true, once: true,
  empty: said.none,
  show(el, host) {
    const none = document.createElement('p')
    none.setAttribute('role', 'status')
    // Said once on the page: a rule that looks for it there is asked again at everything that is drawn.
    let main: Element | null = null
    const keeps = () => { main = el.closest('main') ?? main; main?.toggleAttribute('data-keeps-place', !!main.querySelector('[data-kind=conversation] [data-own]')) }
    const draw = () => {
      const now = host.conversation('first-mate', el)
      // It is in plain sight there, or the window has room for one side and shows the other. One he just added says so.
      if (now === 'beside' || now === 'apart') {
        el.dataset.away = said[now]
        return el.querySelector(':scope > [data-board-empty]') ? undefined : el.replaceChildren()
      }
      delete el.dataset.away
      // One already here says for itself that the Engine has gone, and keeps the words in its box.
      if (now === 'here' || now === 'unreachable' && el.querySelector('[data-own]')) return
      // Nobody to talk to is nothing to show: it says so only where he put it himself.
      if (now === 'none') { if (none.isConnected || el.querySelector('[data-own]')) el.replaceChildren(); return }
      if (none.textContent !== said[now]) none.textContent = said[now]
      if (el.firstChild !== none) el.replaceChildren(none)
    }
    return {
      draw() { draw(); keeps() },
      // Let go of, it finds its last line again when it is back.
      away() { el.replaceChildren(); keeps() },
    }
  },
}
