import { readHTML } from '../../components/pages'
import { escape as e, icon } from '../../design/ui'
import type { PageFound } from '../../application/page-editor'
import type { Kind } from '../block'
import type { Shows } from '../arrangement'
import { choosePart } from './choose'

type Version = Extract<PageFound, { state: 'ok' }>['version']
// The paragraphs a block shows: from the first of its own still in the Page to the last, with anything
// written between them since. With none named, it shows the whole Page.
export function shown(version: Pick<Version, 'paragraphs'>, ids: readonly string[]) {
  if (!ids.length) return version.paragraphs
  const at = version.paragraphs.flatMap((p, i) => ids.includes(p.id) ? [i] : [])
  return at.length ? version.paragraphs.slice(at[0], at.at(-1)! + 1) : []
}
export const said = {
  reading: 'Reading this Page',
  unavailable: 'The Engine isn’t answering, so this Page can’t be shown.',
  unsupported: 'This Engine can’t show Pages until it’s updated.',
  refused: 'You can’t open this Page.',
  gone: 'This Page is gone.',
  cut: 'This part is no longer in the Page.',
  empty: 'Nothing is written here yet.',
}

// Part of a Page. It keeps only which paragraphs, never their words, and reads them again on every save.
export const page: Kind = {
  kind: 'page', name: 'Part of a Page', icon: 'page',
  width: 3, height: { least: 80, first: 0 },
  copies: true, choose: choosePart, rechoose: 'Change the part',
  show(el, host, shows: Shows) {
    const id = String(shows.page), ids = [shows.paragraphs ?? []].flat()
    let found: PageFound | undefined, drawn = '', asked = 0
    function paint() {
      const v = found?.state === 'ok' ? found.version : undefined, parts = v ? shown(v, ids) : []
      const told = !found ? said.reading : found.state !== 'ok' ? found.code === 'not_found' ? said.gone : said[found.state] : !parts.length && ids.length ? said.cut : parts.some(p => p.text.trim()) ? '' : said.empty
      // The list may still know its name.
      const name = v?.title ?? host.pages?.rows().find(r => r.page === id)?.title
      const words = readHTML(parts.map(p => p.text))
      const html = `<h2>${v || name && found?.state === 'unavailable' ? `<button type="button" data-open-page>${e(name?.trim() || 'Untitled')}${icon('chev')}</button>` : e(name?.trim() || 'Page')}</h2>`
        + (told ? `<p role="status">${told}</p>${found?.state === 'unavailable' ? '<button type="button" data-again>Try again</button>' : ''}` : `<div data-page-part>${parts.map((p, i) => `<div data-paragraph="${e(p.id)}">${words[i]}</div>`).join('')}</div>`)
      if (html !== drawn) el.innerHTML = drawn = html
    }
    async function read() {
      const mine = ++asked, next = await host.pages?.read(id).catch(() => undefined) ?? { state: 'unavailable' as const }
      if (mine !== asked) return
      // Words already on screen stay through a moment without the Engine.
      if (next.state === 'ok' || next.state === 'refused' || found?.state !== 'ok') found = next
      paint()
    }
    const stop = host.pages?.changed(() => void read())
    el.addEventListener('click', ev => {
      if ((ev.target as Element).closest('[data-again]')) return void read()
      const at = (ev.target as Element).closest<HTMLElement>('[data-paragraph], [data-open-page]')
      if (!at || getSelection()?.toString()) return
      ev.stopPropagation()
      host.pages?.open(id, at.dataset.paragraph ?? el.querySelector<HTMLElement>('[data-paragraph]')?.dataset.paragraph)
    })
    paint()
    void read()
    return { draw() {}, close: () => stop?.() }
  },
}
