import { listTold, readHTML } from '../../components/pages'
import { escape as e, icon } from '../../design/ui'
import type { Host } from '../block'
import type { Shows } from '../arrangement'

// An arrangement has room for only so much. The block shows all between the first and the last of
// these that are still there, so a long part is held by its ends.
const ENDS = 8
export const ends = (ids: string[]) => ids.length > 2 * ENDS ? [...ids.slice(0, ENDS), ...ids.slice(-ENDS)] : ids

// Which Page, then which part of it: press where the part starts, and again where it ends.
export function choosePart(host: Host): Promise<Shows | undefined> {
  const box = document.createElement('dialog'), from = document.activeElement as HTMLElement | null
  box.dataset.choosePart = ''
  box.setAttribute('aria-labelledby', 'choose-part')
  return new Promise(done => {
    const close = (shows?: Shows) => {
      box.remove()
      if (!shows && from?.isConnected) from.focus({ preventScroll: true })
      done(shows)
    }
    const head = (title: string, back = false) => `<div data-top>${back ? `<button type="button" data-back aria-label="Back to your Pages">${icon('back')}</button>` : ''}<h2 id="choose-part">${title}</h2><button type="button" data-close aria-label="Close">${icon('close')}</button></div>`
    function pages() {
      const rows = (host.pages?.rows() ?? []).filter(r => r.page)
      box.innerHTML = head('Choose a Page') + (rows.length ? `<ul>${rows.map(r => `<li><button type="button" data-page="${e(r.page!)}">${icon('page')}<span>${e(r.title.trim() || 'Untitled')}</span></button></li>`).join('')}</ul>`
        : `<p>${listTold({ state: 'ok', pages: [], drafts: [], unreadable: 0 }, 0)[0]}</p>`)
      box.querySelector<HTMLElement>('ul button, [data-close]')!.focus()
    }
    async function parts(page: string) {
      const found = await host.pages!.read(page).catch(() => undefined)
      if (!box.isConnected) return
      if (found?.state !== 'ok') {
        box.innerHTML = head('Choose a Page', true) + '<p role="status">That Page couldn’t be read. Try again.</p>'
        return box.querySelector<HTMLElement>('[data-back]')!.focus()
      }
      const { title, paragraphs } = found.version, words = readHTML(paragraphs.map(p => p.text))
      let first = -1, last = -1
      box.innerHTML = head(e(title.trim() || 'Untitled'), true) + `<p id="choose-how">Press where the part starts, then where it ends.</p>
        <ol aria-describedby="choose-how">${words.map((w, i) => `<li><button type="button" data-at="${i}" aria-pressed="false">${w}</button></li>`).join('')}</ol>
        <div data-foot><button type="button" data-all>Add the whole Page</button><button type="button" class="primary" data-add disabled>Add this part</button></div>`
      const add = box.querySelector<HTMLButtonElement>('[data-add]')!, all = [...box.querySelectorAll<HTMLElement>('[data-at]')]
      const some = (i: number, j: number) => close({ page, paragraphs: ends(paragraphs.slice(i, j + 1).map(p => p.id)) })
      box.querySelector<HTMLButtonElement>('[data-all]')!.onclick = () => some(0, paragraphs.length)
      add.onclick = () => some(first, last)
      box.querySelector('ol')!.onclick = ev => {
        const at = (ev.target as Element).closest<HTMLElement>('[data-at]')
        if (!at) return
        const n = Number(at.dataset.at)
        // The first press starts it, the second ends it, and a third starts again.
        if (first < 0 || first !== last) first = last = n
        else [first, last] = [Math.min(first, n), Math.max(first, n)]
        all.forEach((b, i) => b.setAttribute('aria-pressed', String(i >= first && i <= last)))
        add.disabled = false
      }
      ;(all[0] ?? box.querySelector<HTMLElement>('[data-back]')!).focus()
    }
    box.onclick = ev => {
      ev.stopPropagation()
      const b = (ev.target as Element).closest<HTMLElement>('button')
      if (ev.target === box || b?.matches('[data-close]')) close()
      else if (b?.matches('[data-back]')) pages()
      else if (b?.dataset.page) void parts(b.dataset.page)
    }
    box.oncancel = ev => { ev.preventDefault(); close() }
    document.querySelector('main-host')!.append(box)
    box.showModal()
    pages()
  })
}
