// The one line that says what just happened, or that nothing waits.
export function attachSaid(root: HTMLElement) {
  const said = document.createElement('p')
  said.dataset.shortcutSaid = ''
  said.setAttribute('role', 'status')
  said.setAttribute('aria-live', 'polite')
  root.append(said)
  let quiet = 0, failing = '', until = 0
  // What went wrong stays up longer, as does what is said only once: it needs reading, and often acting on. What is said
  // while it is still up goes beside it, never in its place.
  return (text: string, { offScreen = false, failed = false, long = false } = {}) => {
    const kept = failing && failing !== text ? failing + ' ' : ''
    until = Math.max(failing ? until : 0, performance.now() + (failed || long ? 10000 : 4000))
    if (failed) failing = kept + text
    said.toggleAttribute('data-off-screen', offScreen && !kept)
    said.textContent = kept + text
    clearTimeout(quiet)
    quiet = window.setTimeout(() => { said.textContent = failing = '' }, until - performance.now())
  }
}
