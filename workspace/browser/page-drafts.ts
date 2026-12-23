import {
  changeBlock,
  insertBlock,
  newPage,
  removeBlock,
  renamePage,
  pageSave,
  loadPage,
  savePage,
  type BlockKind,
  type PageDocument,
  type PageHost,
  type Page,
} from '../application/page-editor'
export type { PageHost } from '../application/page-editor'
const labels: Record<BlockKind, string> = {
  paragraph: 'Paragraph',
  heading: 'Heading',
  'to-do': 'To-do',
  quote: 'Quote',
}
const kinds = Object.keys(labels) as BlockKind[]
export function pageDrafts(root: HTMLElement, tools: HTMLElement, host?: PageHost) {
  const ship = host?.ship ?? 'draft'
  const element = <K extends keyof HTMLElementTagNameMap>(tag: K, label = '') => {
    const el = document.createElement(tag)
    el.textContent = label
    return el
  }
  const button = (name: string, run: () => void) => {
    const b = element('button', name)
    b.type = 'button'
    b.onclick = run
    return b
  }
  const sheet = element('dialog')
  sheet.dataset.pageLibrary = ''
  sheet.setAttribute('aria-label', 'Pages')
  const sidebar = element('aside'),
    area = element('section'),
    list = element('div')
  const search = element('input')
  search.type = 'search'
  search.placeholder = 'Find a page'
  search.setAttribute('aria-label', 'Find a page')
  const close = button('Close', () => sheet.close())
  const info = element(
    'p',
    host
      ? 'Save to keep changes on this Ship.'
      : 'Drafts stay in this window only. Copy your work before quitting. Nothing is sent.',
  )
  const pages: Page[] = []
  let selected: Page | undefined
  let generation = 0
  sheet.addEventListener('close', () => {
    generation++
  })
  function index() {
    const q = search.value.trim().toLowerCase()
    list.replaceChildren()
    for (const page of pages) {
      if (
        q &&
        ![page.doc.title, page.source, ...page.doc.blocks.map((b) => b.text)].some((s) =>
          s.toLowerCase().includes(q),
        )
      )
        continue
      const link = button(page.doc.title || 'Untitled', () => open(page))
      if (page === selected) link.setAttribute('aria-current', 'page')
      list.append(link)
    }
    if (q && !list.childElementCount) list.textContent = 'No matching pages'
  }

  async function save(page: Page, adapter: PageHost) {
    await savePage(page, adapter, crypto.randomUUID(), () => open(page))
    if (selected === page && area.querySelector('[aria-label="Page title"]')) open(page, !sheet.open)
    else index()
  }
  function open(page: Page, hidden = false) {
    generation++
    selected = page
    area.dataset.localPage = page.id
    index()
    const title = element('input')
    title.placeholder = 'Untitled'
    title.setAttribute('aria-label', 'Page title')
    title.value = page.doc.title
    const status = element('p', page.outcome)
    status.setAttribute('role', 'status')
    const update = (doc: PageDocument) => {
      generation++
      page.doc = doc
      if (page.outcome && !page.conflict) status.textContent = page.outcome = ''
      index()
    }
    title.oninput = () => update(renamePage(page.doc, title.value))
    const body = element('div')
    function render(focus?: string) {
      body.replaceChildren()
      for (const [i, b] of page.doc.blocks.entries()) {
        const line = element('div')
        line.dataset.pageBlock = b.key
        line.dataset.blockKind = labels[b.kind]
        const picker = element('select')
        picker.setAttribute('aria-label', 'Block ' + (i + 1) + ' type')
        for (const kind of kinds) picker.add(new Option(labels[kind], labels[kind]))
        picker.value = labels[b.kind]
        picker.onchange = () => {
          update(changeBlock(page.doc, b.key, kinds[picker.selectedIndex], page.doc.blocks[i].text))
          render(b.key)
        }
        const field = element('textarea')
        field.rows = 1
        field.placeholder = b.kind === 'paragraph' ? 'Start writing…' : labels[b.kind]
        field.setAttribute('aria-label', labels[b.kind] + ' ' + (i + 1))
        field.value = b.text
        field.oninput = () => update(changeBlock(page.doc, b.key, b.kind, field.value))
        field.onkeydown = (e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !e.metaKey && !e.ctrlKey) {
            e.preventDefault()
            const left = changeBlock(page.doc, b.key, b.kind, field.value.slice(0, field.selectionStart))
            update(
              insertBlock(
                left,
                i + 1,
                b.kind === 'to-do' ? 'to-do' : 'paragraph',
                field.value.slice(field.selectionEnd),
              ),
            )
            render(page.doc.blocks[i + 1].key)
          } else if (e.key === 'Backspace' && !e.isComposing && !field.value && i) {
            e.preventDefault()
            update(removeBlock(page.doc, b.key))
            render(page.doc.blocks[i - 1].key)
          }
        }
        line.append(picker)
        if (b.kind === 'to-do') {
          const check = element('input')
          check.type = 'checkbox'
          check.checked = b.done
          check.setAttribute('aria-label', 'Completed task ' + (i + 1))
          check.onchange = () =>
            update(changeBlock(page.doc, b.key, b.kind, page.doc.blocks[i].text, check.checked))
          line.append(check)
        }
        line.append(field)
        body.append(line)
        if (focus === b.key) {
          field.focus()
          field.setSelectionRange(0, 0)
        }
      }
    }
    const copy = button('Select Markdown', () => {
      generation++
      const text = element('textarea')
      text.readOnly = true
      text.setAttribute('aria-label', 'Markdown to copy')
      const doc = page.doc
      let parts
      try {
        parts = pageSave(doc.title.trim() ? doc : renamePage(doc, 'Untitled')).change.paragraphs
      } catch {
        parts = doc.blocks.map((b) => b.original ?? b.text)
      }
      text.value = [
        '# ' + (doc.title || 'Untitled'),
        page.source,
        ...parts.map((p) => (typeof p === 'string' ? p : p.text)),
      ]
        .filter(Boolean)
        .join('\n\n')
      area.replaceChildren(
        button('Back to page', () => open(page)),
        text,
      )
      text.rows = 12
      text.select()
    })
    area.replaceChildren(title)
    if (page.source) area.append(element('small', page.source))
    const add = button('+ Add block', () => {
      update(insertBlock(page.doc, page.doc.blocks.length, 'paragraph'))
      render(page.doc.blocks.at(-1)!.key)
    })
    area.append(body, add, copy)
    render()
    if (host) {
      if (page.source) status.textContent = 'Linked annotations and issue drafts stay in this window only.'
      else {
        const commit = button('Save', () => void save(page, host))
        commit.disabled = !!page.pending || !!page.conflict
        area.append(commit)
      }
      area.append(status)
      if (page.conflict) {
        for (const [label, version] of [
          ['Saved version', page.conflict.current],
          ['Original version', page.conflict.base],
        ] as const) {
          const details = element('details')
          const source = version.base!
          details.append(
            element('summary', label + ' · ' + source.title),
            element('pre', source.paragraphs.map((p) => p.text).join('\n\n')),
          )
          area.append(details)
        }
      }
      if (page.pending) {
        for (const control of area.querySelectorAll<
          HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
        >('input,textarea,select'))
          control.disabled = true
        add.disabled = true
      }
    }
    title.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        body.querySelector('textarea')?.focus()
      }
    }
    if (hidden) return
    if (!sheet.open) sheet.showModal()
    if (page.pending) copy.focus()
    else if (page.doc.title) body.querySelector('textarea')?.focus()
    else title.focus()
  }
  function create(title = '', source = '') {
    search.value = ''
    const page = { id: crypto.randomUUID(), source, doc: insertBlock(newPage(ship, title), 0, 'paragraph') }
    pages.unshift(page)
    open(page)
  }
  async function read(page: string) {
    if (!host || host.ship !== ship || pages.some((p) => p.pending)) return false
    const existing = pages.find((p) => p.doc.base?.page === page)
    if (existing) {
      open(existing)
      return true
    }
    const ticket = ++generation
    try {
      const loaded = await loadPage(host, ship, page)
      if (ticket !== generation) return false
      pages.unshift(loaded)
      open(loaded)
      return true
    } catch {
      return false
    }
  }
  search.oninput = index
  sidebar.append(
    element('h2', 'Pages'),
    button('+ New page', () => create()),
    search,
    list,
  )
  const bar = element('header')
  bar.append(info, close)
  sheet.append(bar, sidebar, area)
  root.append(sheet)
  area.append(
    element('h2', 'Create your first page'),
    button('+ New page', () => create()),
  )
  tools.prepend(
    button('Pages', () => {
      sheet.showModal()
      search.focus()
    }),
  )
  return Object.assign(create, { read })
}
