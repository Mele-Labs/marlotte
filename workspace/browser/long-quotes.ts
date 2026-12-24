// A long quote in a sent message stands as its start: what is below fades out, and “Show all” says so in words.
// Neither is there once all of it is in view.
export function longQuotes(el: HTMLElement) {
  const whole = new Set<string>()
  const quoteOf = (x: Element) => x.closest<HTMLElement>('[data-own-quote]')!
  const key = (x: Element) => `${x.closest<HTMLElement>('[data-id]')!.dataset.id} ${quoteOf(x).dataset.ownQuote}`
  const look = (words: HTMLElement) => {
    if (!words.isConnected) return sizes.unobserve(words)
    const all = whole.has(key(words)), long = !all && words.scrollHeight > words.clientHeight + 1
    words.toggleAttribute('data-whole', all)
    words.toggleAttribute('data-below', long && words.scrollTop + words.clientHeight < words.scrollHeight - 1)
    quoteOf(words).querySelector<HTMLElement>('[data-own-whole]')!.hidden = !long
  }
  const sizes = new ResizeObserver(all => { for (const x of all) look(x.target as HTMLElement) })
  el.addEventListener('scroll', event => { if ((event.target as Element).matches?.('[data-own-quote] > blockquote')) look(event.target as HTMLElement) }, { capture: true, passive: true })
  el.addEventListener('click', event => {
    const button = (event.target as Element).closest('[data-own-whole]')
    if (!button) return
    const quote = quoteOf(button), words = quote.querySelector<HTMLElement>('blockquote')!, to = quote.querySelector<HTMLElement>('summary') ?? words
    whole.add(key(button))
    // The button goes, so the keyboard stays with what it opened.
    if (to === words) words.tabIndex = -1
    to.focus({ preventScroll: true })
    look(words)
  })
  return { drawn(row: HTMLElement) { for (const words of row.querySelectorAll<HTMLElement>('[data-own-quote] > blockquote')) { look(words); sizes.observe(words) } } }
}
