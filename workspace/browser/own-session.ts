// Wires one crew member's conversation: components/own-session.ts draws it, main runs it.
import { ownBarHTML, ownBoxHTML, ownHeadHTML, ownItemHTML, ownNoticeHTML, type OwnItem, type OwnPage, type OwnPort } from '../components/own-session'

// On Home only its message box shows. `sent` opens the conversation around that box, and `leave` goes back.
export function ownConversation(port: OwnPort, name: string, scroller: HTMLElement, sent: () => void, leave: () => void) {
  const el = document.createElement('article')
  el.dataset.own = name
  el.innerHTML = ownBoxHTML(name)
  const get = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!
  const head = get('[data-own-head]'), thread = get('[data-own-thread]'), notice = get('[data-own-notice]'), field = get<HTMLTextAreaElement>('textarea'),
    picks = get('[data-own-picks]'), offers = get('[data-own-offers]'), pictures = get('[data-own-pictures]'), feedback = get('[data-own-feedback]'),
    sendButton = get<HTMLButtonElement>('[data-own-act=send]'), stopButton = get<HTMLButtonElement>('[data-own-act=stop]')
  const items = new Map<string, OwnItem>(), rows = new Map<string, HTMLElement>(), opened = new Set<string>()
  let page: OwnPage | undefined, images: string[] = [], pinned = true, reading = false, again = false
  const shown = () => el.isConnected && !el.closest('[hidden]')
  const open = () => shown() && !!el.closest('.crew')

  // The page follows its newest line until the owner scrolls away from it.
  scroller.addEventListener('scroll', () => { if (open()) pinned = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 24 }, { passive: true })
  const follow = () => { if (pinned && open()) scroller.scrollTop = scroller.scrollHeight }

  new ResizeObserver(follow).observe(scroller)

  const put = (host: HTMLElement, html: string) => { if (host.dataset.drawn === html) return; host.dataset.drawn = html; host.innerHTML = html }
  function draw(id: string) {
    const i = items.get(id)
    if (!i || !page) return
    const inner = i.kind === 'tool' ? [...items.values()].filter(x => x.kind === 'tool' && x.parent === i.use) : []
    const t = document.createElement('template')
    t.innerHTML = ownItemHTML(i, page, opened.has(id), inner, x => opened.has(x))
    const next = t.content.firstElementChild as HTMLElement, old = rows.get(id)
    const held = old?.contains(document.activeElement)
    if (old) old.replaceWith(next)
    rows.set(id, next)
    // The line answered is gone from under the keyboard, so the message box takes it.
    if (held && !next.querySelector('[data-waiting]')) field.focus({ preventScroll: true })
  }
  async function refresh() {
    if (reading) { again = true; return }
    reading = true
    try {
      do {
        again = false
        const next = await port.page(name, page?.rev ?? 0)
        const before = page?.state
        page = next
        const dirty = new Set<string>()
        for (const i of next.items) {
          items.set(i.id, i)
          const parent = i.kind === 'tool' && i.parent ? [...items.values()].find(x => x.kind === 'tool' && x.use === i.parent) : undefined
          dirty.add(parent?.id ?? i.id)
        }
        // A message still waiting says what it waits for.
        if (before !== next.state) for (const i of items.values()) if (i.kind === 'you' && i.queued) dirty.add(i.id)
        const there = new Set(next.order)
        for (const id of [...items.keys()]) if (!there.has(id)) { items.delete(id); rows.get(id)?.remove(); rows.delete(id) }
        for (const id of dirty) draw(id)
        let at: Element | null = thread.firstElementChild
        for (const id of next.order) {
          const row = rows.get(id), i = items.get(id)
          if (!row || (i?.kind === 'tool' && i.parent)) continue
          if (row === at) at = at.nextElementSibling
          else thread.insertBefore(row, at)
        }
        put(head, ownHeadHTML(next))
        const words = ownNoticeHTML(next)
        put(notice, words)
        notice.hidden = !words
        if (!picks.contains(document.activeElement) || before !== next.state) put(picks, ownBarHTML(next))
        field.placeholder = next.project ? `Message ${next.title}` : 'Choose a project first'
        field.setAttribute('aria-label', `Message ${next.title}`)
        el.dataset.state = next.state
        controls()
        follow()
      } while (again)
    } finally { reading = false }
  }
  const busy = () => !!page && ['starting', 'working', 'waiting'].includes(page.state)
  function controls() {
    const words = !!field.value.trim() || images.length > 0
    sendButton.disabled = !words || !page?.project
    // One button: Stop while it works, until there are words to send.
    sendButton.hidden = busy() && !words
    stopButton.hidden = !busy() || words
  }

  const refusals: Record<string, string> = { project: 'Choose a project first.', start: 'Not sent. Claude Code isn’t running.', busy: 'Stop the current turn first.', state: 'That’s no longer waiting.', cancelled: '' }
  async function act(request: { action: string; [more: string]: unknown }) {
    let out: Awaited<ReturnType<OwnPort['act']>>
    try { out = await port.act({ role: name, ...request }) } catch { out = false }
    feedback.textContent = out && out.ok ? '' : out && out.why ? out.why : out && out.refused !== undefined ? refusals[out.refused] ?? '' : 'That didn’t go through. Try again.'
    return !!out && !!out.ok
  }
  async function send() {
    const text = field.value, pictured = images
    if ((!text.trim() && !pictured.length) || !page?.project) return
    pinned = true
    field.value = ''
    images = []
    paintPictures()
    offer()
    controls()
    const went = act({ action: 'send', text, images: pictured })
    sent()
    // Words that didn't go come back, before anything typed since.
    if (await went) return
    field.value = [text, field.value].filter(Boolean).join('\n')
    images = [...pictured, ...images]
    paintPictures()
    controls()
  }

  // ---- / for commands and @ for files ----
  let found: Array<{ value: string; about?: string }> = [], at = 0, from = 0, asking = 0
  async function offer() {
    const mine = ++asking, left = field.value.slice(0, field.selectionStart)
    const slash = /^\/([\w:-]*)$/.exec(left), file = /(?:^|\s)@([^\s@]*)$/.exec(left)
    let next: typeof found = []
    if (slash && page) {
      from = 0
      const q = slash[1].toLowerCase()
      next = page.commands.filter(c => c.name.toLowerCase().includes(q)).sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q))).slice(0, 12).map(c => ({ value: '/' + c.name, about: c.about }))
    } else if (file) {
      from = left.length - file[1].length - 1
      next = (await port.files(name, file[1]).catch(() => [])).map(f => ({ value: '@' + (f.includes(' ') ? `"${f}"` : f) }))
    }
    if (mine !== asking) return
    found = next
    at = 0
    paintOffers()
  }
  function paintOffers() {
    offers.hidden = !found.length
    offers.replaceChildren(...found.map((f, n) => {
      const li = document.createElement('li')
      li.id = `${offers.id}-${n}`
      li.setAttribute('role', 'option')
      li.setAttribute('aria-selected', String(n === at))
      li.append(f.value)
      if (f.about) { const s = document.createElement('small'); s.textContent = f.about; li.append(s) }
      li.onmousedown = ev => { ev.preventDefault(); at = n; take() }
      return li
    }))
    if (found.length) { field.setAttribute('aria-activedescendant', `${offers.id}-${at}`); offers.children[at].scrollIntoView({ block: 'nearest' }) }
    else field.removeAttribute('aria-activedescendant')
  }
  function take() {
    field.setRangeText(found[at].value + ' ', from, field.selectionStart, 'end')
    found = []
    paintOffers()
    controls()
  }

  // ---- Pictures ----
  function paintPictures() {
    pictures.replaceChildren(...images.map((src, n) => {
      const b = document.createElement('button'), img = document.createElement('img')
      b.type = 'button'
      b.setAttribute('aria-label', 'Remove picture ' + (n + 1))
      img.src = src
      img.alt = ''
      b.append(img)
      b.onclick = () => { images = images.filter((_, i) => i !== n); paintPictures(); controls(); field.focus() }
      return b
    }))
  }
  function add(files: Iterable<File>) {
    for (const f of files) if (/^image\/(png|jpeg|gif|webp)$/.test(f.type)) {
      const r = new FileReader()
      r.onload = () => { images = [...images, String(r.result)]; paintPictures(); controls(); follow() }
      r.readAsDataURL(f)
    }
  }

  // Its own keys and presses: the crew page around it has others for the same names.
  el.addEventListener('keydown', ev => {
    ev.stopPropagation()
    if (ev.target instanceof HTMLInputElement && ev.key === 'Enter' && ev.target.matches('[data-own-reason]')) {
      ev.preventDefault()
      const id = ev.target.closest<HTMLElement>('[data-id]')?.dataset.id, message = ev.target.value
      if (id && message.trim()) void act({ action: 'answer', id, behavior: 'deny', message })
      return
    }
    if (ev.target !== field) return
    if (found.length && !ev.isComposing) {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); at = (at + (ev.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length; return paintOffers() }
      if (ev.key === 'Tab' || (ev.key === 'Enter' && !ev.shiftKey && field.value.slice(from, field.selectionStart) !== found[at].value)) { ev.preventDefault(); return take() }
      if (ev.key === 'Escape') { ev.preventDefault(); found = []; return paintOffers() }
    }
    if (ev.key === 'Escape' && open()) { ev.preventDefault(); return busy() ? void act({ action: 'stop' }) : leave() }
    if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return
    ev.preventDefault()
    if (!ev.repeat) void send()
  })
  el.addEventListener('input', ev => {
    ev.stopPropagation()
    if (ev.target !== field) return
    controls()
    follow()
    void offer()
  })
  el.addEventListener('paste', ev => { const files = ev.clipboardData?.files; if (files?.length) { ev.preventDefault(); add(files) } })
  el.addEventListener('dragover', ev => { if (ev.dataTransfer?.types.includes('Files')) ev.preventDefault() })
  el.addEventListener('drop', ev => { if (ev.dataTransfer?.files.length) { ev.preventDefault(); add(ev.dataTransfer.files) } })
  el.addEventListener('submit', ev => ev.preventDefault())
  el.addEventListener('change', ev => {
    ev.stopPropagation()
    const pick = ev.target
    if (pick instanceof HTMLSelectElement && pick.dataset.ownPick) void act({ action: pick.dataset.ownPick, value: pick.value }).then(ok => { if (!ok) { delete picks.dataset.drawn; if (page) put(picks, ownBarHTML(page)) } })
  })
  // Nothing is drawn inside a line until it is opened: some hold a lot.
  el.addEventListener('click', ev => {
    ev.stopPropagation()
    const target = ev.target as Element
    const summary = target.closest('summary'), row = target.closest<HTMLElement>('[data-id]')
    if (summary && row) {
      ev.preventDefault()
      const id = row.dataset.id!, i = items.get(id)
      opened.has(id) ? opened.delete(id) : opened.add(id)
      const parent = i?.kind === 'tool' && i.parent ? [...items.values()].find(x => x.kind === 'tool' && x.use === i.parent) : undefined
      draw(parent?.id ?? id)
      return el.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] summary`)?.focus({ preventScroll: true })
    }
    const b = target.closest<HTMLButtonElement>('button[data-own-act]:enabled')
    if (!b) return
    const action = b.dataset.ownAct!, id = row?.dataset.id
    if (action === 'send') return void send()
    if (action === 'answers' && id) {
      const i = items.get(id), answers: Record<string, string> = {}
      const all = i?.kind === 'tool' && Array.isArray(i.input.questions) ? i.input.questions as Array<{ question: string }> : []
      row!.querySelectorAll('fieldset').forEach((f, n) => {
        const picked = [...f.querySelectorAll<HTMLInputElement>('input:checked')].map(x => x.value), own = f.querySelector<HTMLInputElement>('[data-own-other]')!.value.trim()
        if (own) picked.push(own)
        if (picked.length) answers[all[n].question] = picked.join(', ')
      })
      if (Object.keys(answers).length < all.length) { feedback.textContent = 'Answer each question, or choose Skip.'; return }
      return void act({ action: 'answer', id, behavior: 'allow', answers })
    }
    if (['allow', 'always', 'deny'].includes(action) && id) return void act({ action: 'answer', id, behavior: action, message: row!.querySelector<HTMLInputElement>('[data-own-reason]')?.value })
    void act({ action }).then(() => { if (action === 'project') field.focus() })
  })
  const wake = () => void port.act({ action: 'open', role: name }).catch(() => {})
  // Read on Home, the session wakes when the owner goes to write.
  field.addEventListener('focus', () => { if (!open()) wake() })
  port.changed(() => { if (shown()) void refresh() })
  return {
    el,
    // Shown: what changed while it was away is read, and the session is there to talk to.
    async show() { await refresh(); follow(); wake() },
    read: refresh,
  }
}
