import { embeds } from '../database/embeds'
import '../database/page'
import { glyph, now, quoteHTML } from './look'
import { port } from './port'

// A decision quoted live in a Page. The Page keeps one line, a link to it, and the quote stands over that
// line's place, as a database does.
const LINE = /\]\(marlotte:decision\/([\w-]+)\)$/
const link = (id: string) => `[${now(port().get(id)!).words.replace(/[[\]\\]/g, '')}](marlotte:decision/${id})`
const items = embeds.items, page = embeds.page
embeds.items = word => {
  const w = word.trim(), all = !w || 'decisions'.startsWith(w.toLowerCase()) ? port().all().filter(d => !d.replacedBy && !d.ended).slice(0, w ? 5 : 2).map(d => d.id) : port().find(w).slice(0, 5).map(x => x.id)
  return [...items(word), ...all.map((id, n) => ({ name: now(port().get(id)!).words, what: 'Quote this decision', icon: glyph, head: n ? undefined : 'Decisions', source: () => link(id) }))]
}
let away = () => {}
embeds.page = (box, id, title, text) => {
  away()
  page(box, id, title, text)
  const layer = document.createElement('div'), held = new Map<string, { el: HTMLElement; id: string; size: ResizeObserver }>()
  layer.dataset.decLayer = ''
  box.append(layer)
  let n = 0
  function place() {
    const keep = new Set<string>()
    for (const line of text.querySelectorAll<HTMLElement>('[data-page-block][data-info]')) {
      const of = LINE.exec(line.dataset.info!)?.[1], key = line.dataset.pageBlock!
      if (!of || !port().get(of)) continue
      keep.add(key)
      let it = held.get(key)
      if (!it) {
        const el = document.createElement('div'), name = '--dec-' + ++n
        el.dataset.decEmbed = ''
        el.innerHTML = quoteHTML(port().get(of)!)
        el.style.setProperty('position-anchor', name)
        layer.append(el)
        const size = new ResizeObserver(() => { const now = text.querySelector<HTMLElement>(`[data-page-block="${CSS.escape(key)}"]`), tall = Math.ceil(el.getBoundingClientRect().height) + 'px'; if (now && now.style.height !== tall) now.style.height = tall })
        size.observe(el)
        held.set(key, it = { el, id: of, size })
      }
      line.ariaLabel = 'Decision: ' + now(port().get(of)!).words
      const name = it.el.style.getPropertyValue('position-anchor')
      if (line.style.getPropertyValue('anchor-name') !== name) { line.style.setProperty('anchor-name', name); line.style.height = Math.ceil(it.el.getBoundingClientRect().height) + 'px' }
    }
    for (const [key, x] of held) if (!keep.has(key)) { x.size.disconnect(); x.el.remove(); held.delete(key) }
  }
  const seen = new MutationObserver(place)
  seen.observe(text, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-info'] })
  const stop = port().changed(() => { for (const x of held.values()) x.el.innerHTML = quoteHTML(port().get(x.id)!) })
  away = () => { seen.disconnect(); stop(); for (const x of held.values()) x.size.disconnect() }
  place()
}
