import { listTold, readHTML } from '../../components/pages'
import { escape as e, icon } from '../../design/ui'
import type { Host } from '../block'
import type { Shows } from '../arrangement'

// An arrangement has room for only so much. The block shows all between the first and the last of
// these that are still there, so a long part is held by its ends.
const ENDS = 8
export const ends = (ids: string[]) => ids.length > 2 * ENDS ? [...ids.slice(0, ENDS), ...ids.slice(-ENDS)] : ids

// A list longer than this gets a box to find a Page in.
const MANY = 8
// How near the list's edge a sweep scrolls it.
const EDGE = 36

// Which Page, then which part of it: drag over it, or press where it starts and then where it ends.
// With `now`, it opens on the part a block already shows.
export function choosePart(host: Host, now?: Shows): Promise<Shows | undefined> {
  const box = document.createElement('dialog')
  box.dataset.choosePart = ''
  box.setAttribute('aria-labelledby', 'choose-part')
  return new Promise(done => {
    const close = (shows?: Shows) => { box.remove(); done(shows) }
    const head = (title: string, back = false) => `<div data-top>${back ? `<button type="button" data-back aria-label="Back to your Pages">${icon('back')}</button>` : ''}<h2 id="choose-part">${title}</h2><button type="button" data-close aria-label="Close">${icon('close')}</button></div>`
    function pages(from?: string) {
      const rows = (host.pages?.rows() ?? []).filter(r => r.page)
      box.innerHTML = head('Choose a Page') + (rows.length ? (rows.length > MANY ? '<input type="search" data-find aria-label="Find a Page" placeholder="Find a Page" autocomplete="off">' : '')
        + `<ul>${rows.map(r => `<li><button type="button" data-page="${e(r.page!)}">${icon('page')}<span>${e(r.title.trim() || 'Untitled')}</span></button></li>`).join('')}</ul><p role="status" data-none hidden>No Page has that in its name.</p>`
        : `<p>${listTold({ state: 'ok', pages: [], drafts: [], unreadable: 0 }, 0)[0]}</p>`)
      const find = box.querySelector<HTMLInputElement>('[data-find]'), list = box.querySelector('ul')
      if (find) {
        // The list keeps its room, so nothing moves while he types.
        list!.style.minHeight = list!.offsetHeight + 'px'
        find.oninput = () => {
          const words = find.value.trim().toLowerCase()
          let any = false
          for (const li of list!.children as Iterable<HTMLElement>) any = !(li.hidden = !li.textContent!.toLowerCase().includes(words)) || any
          list!.hidden = !any
          box.querySelector<HTMLElement>('[data-none]')!.hidden = any
        }
      }
      ;(box.querySelector<HTMLElement>(from ? `[data-page="${CSS.escape(from)}"]` : '[data-page]') ?? box.querySelector<HTMLElement>('[data-page], [data-close]')!).focus()
    }
    async function parts(page: string, ids?: string[]) {
      const found = await host.pages!.read(page).catch(() => undefined)
      if (!box.isConnected) return
      if (found?.state !== 'ok') {
        box.innerHTML = head('Choose a Page', true) + '<p role="status">That Page couldn’t be read. Try again.</p>'
        box.querySelector<HTMLElement>('[data-back]')!.onclick = () => pages(page)
        return box.querySelector<HTMLElement>('[data-back]')!.focus()
      }
      const { title, paragraphs } = found.version, words = readHTML(paragraphs.map(p => p.text)), verb = now ? 'Show' : 'Add'
      box.innerHTML = head(e(title.trim() || 'Untitled'), true) + `<p id="choose-how">Drag over the part you want, or press where it starts and then where it ends.</p>
        <ol aria-describedby="choose-how">${words.map((w, i) => `<li><button type="button" data-at="${i}" aria-pressed="false">${w}</button></li>`).join('')}</ol>
        <div data-foot><button type="button" data-all>${verb} the whole Page</button><button type="button" class="primary" data-add disabled>${verb} this part</button></div>`
      box.querySelector<HTMLElement>('[data-back]')!.onclick = () => pages(page)
      const list = box.querySelector<HTMLElement>('ol')!, add = box.querySelector<HTMLButtonElement>('[data-add]')!, all = [...list.querySelectorAll<HTMLElement>('[data-at]')]
      let first = -1, last = -1
      const pick = (a: number, b: number) => {
        [first, last] = [Math.min(a, b), Math.max(a, b)]
        all.forEach((x, i) => x.setAttribute('aria-pressed', String(i >= first && i <= last)))
        add.disabled = first < 0
      }
      box.querySelector<HTMLButtonElement>('[data-all]')!.onclick = () => close({ page })
      add.onclick = () => close({ page, paragraphs: ends(paragraphs.slice(first, last + 1).map(p => p.id)) })
      sweep(list, pick)
      list.addEventListener('click', ev => {
        const at = (ev.target as Element).closest<HTMLElement>('[data-at]')
        if (!at) return
        const n = Number(at.dataset.at)
        // The first press starts it, the second ends it, and a third starts again.
        pick(first < 0 || first !== last ? n : first, n)
      })
      const shown = ids ? paragraphs.flatMap((p, i) => ids.includes(p.id) ? [i] : []) : []
      if (shown.length) pick(shown[0], shown.at(-1)!)
      ;(all[Math.max(0, first)] ?? box.querySelector<HTMLElement>('[data-back]')!).focus()
    }
    box.onclick = ev => {
      ev.stopPropagation()
      const b = (ev.target as Element).closest<HTMLElement>('button')
      if (ev.target === box || b?.matches('[data-close]')) close()
      else if (b?.dataset.page) void parts(b.dataset.page)
    }
    // The arrows go down the list, and letters typed on it find a Page.
    box.onkeydown = ev => {
      const find = box.querySelector<HTMLInputElement>('[data-find]'), list = [...box.querySelectorAll<HTMLElement>('li:not([hidden]) > button')], at = list.indexOf(document.activeElement as HTMLElement)
      if (ev.target === find && ev.key === 'Enter') { ev.preventDefault(); return list[0]?.click() }
      const to = ev.key === 'ArrowDown' ? at + 1 : ev.key === 'ArrowUp' ? at - 1 : undefined
      if (to !== undefined && (at >= 0 || ev.target === find)) {
        ev.preventDefault()
        ;(to < 0 ? find ?? list[0] : list[Math.min(to, list.length - 1)])?.focus()
      } else if (find && at >= 0 && ev.key.length === 1 && ev.key !== ' ' && !ev.metaKey && !ev.ctrlKey && !ev.altKey) find.focus()
    }
    box.oncancel = ev => { ev.preventDefault(); close() }
    document.querySelector('main-host')!.append(box)
    box.showModal()
    if (now?.page) {
      box.innerHTML = head('Choose a part')
      void parts(String(now.page), [now.paragraphs ?? []].flat())
    } else pages()
  })
}

// Dragging down or up the list picks every paragraph from where it began to where the pointer is.
function sweep(list: HTMLElement, pick: (from: number, to: number) => void) {
  let from = -1, y = 0, frame = 0, swept = false
  const under = () => {
    const r = list.getBoundingClientRect(), el = document.elementFromPoint(r.left + r.width / 2, Math.max(r.top + 1, Math.min(r.bottom - 1, y)))?.closest<HTMLElement>('[data-at]')
    return el && list.contains(el) ? Number(el.dataset.at) : undefined
  }
  const run = () => {
    const r = list.getBoundingClientRect(), up = r.top + EDGE - y, down = y - (r.bottom - EDGE), n = under()
    list.scrollTop += up > 0 ? -Math.min(up, EDGE) / 4 : down > 0 ? Math.min(down, EDGE) / 4 : 0
    if (n !== undefined) pick(from, n)
    frame = requestAnimationFrame(run)
  }
  const stop = () => { cancelAnimationFrame(frame); from = -1; frame = 0 }
  list.onpointerdown = ev => {
    swept = false
    const at = (ev.target as Element).closest<HTMLElement>('[data-at]')
    if (ev.button === 0 && ev.pointerType !== 'touch' && at) from = Number(at.dataset.at)
  }
  list.onpointermove = ev => {
    y = ev.clientY
    if (from < 0 || frame) return
    const n = under()
    if (n === undefined || n === from) return
    swept = true
    list.setPointerCapture(ev.pointerId)
    run()
  }
  list.onpointerup = () => { if (frame) { cancelAnimationFrame(frame); run() } stop() }
  list.onpointercancel = list.onlostpointercapture = stop
  // The press that ends a sweep picks nothing more.
  list.addEventListener('click', ev => { if (swept && ev.detail) { swept = false; ev.stopImmediatePropagation(); ev.stopPropagation() } })
}
