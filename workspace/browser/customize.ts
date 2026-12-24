import { arrangements, sectionSizes, type Arrangement, type Arrangements, type Look } from '../application/preferences'
import { node, press, sidePanel } from './reports'
import { shown } from './things'

// The sections a screen is made of, in the order it draws them. `always` is never hidden, because the
// crew waits on it. `fixed` stays where it is.
type Section = { id: string; name: string; at: string; always?: true; fixed?: true }
type Screen = { id: string; name: string; at: string; sections: Section[] }
const screens: Screen[] = [
  { id: 'home', name: 'Home', at: 'main > .home-brief', sections: [
    { id: 'crew', name: 'First mate', at: '[data-home-hero]', fixed: true },
    { id: 'focus', name: 'Current Voyage', at: '[data-ship-focus]' },
    { id: 'needs', name: 'Needs you', at: '[data-home-needs]', always: true },
    { id: 'waits', name: 'From the crew', at: '[data-home-waits]', always: true },
    { id: 'missions', name: 'Missions and Voyages', at: '[data-home-work]' },
    { id: 'duties', name: 'Crew', at: '[data-home-duties]' },
    { id: 'pages', name: 'Pages', at: '[data-home-pages]' },
  ] },
  { id: 'voyage', name: 'Voyages', at: 'main [data-journal=ready]:not([data-view]) > [data-columns]', sections: [
    { id: 'needs', name: 'Needs you', at: '[data-waiting]', always: true },
    { id: 'progress', name: 'In progress', at: '[data-progress-view]' },
    { id: 'plan', name: 'Plan', at: '[data-plan-column]' },
    { id: 'update', name: 'Crew update', at: '[data-handoff]' },
    { id: 'decided', name: 'Decided', at: '[data-decided]' },
    { id: 'ask', name: 'Message First mate', at: '[data-voyage-ask]' },
    { id: 'pages', name: 'Pages', at: '[data-place-pages]' },
    { id: 'record', name: 'Past record', at: '[data-past-record]' },
    { id: 'visuals', name: 'Visual evidence', at: '[data-visuals]' },
  ] },
  { id: 'sidebar', name: 'Sidebar', at: '.shell > nav', sections: [{ id: 'sidebar', name: 'Sidebar', at: '[role=tree]', always: true, fixed: true }] },
]
// Moves a drawn element without taking the keys from it.
export function moveTo(into: Element, el: Element, before: Node | null) {
  if (el.isConnected) (into as Element & { moveBefore(el: Node, before: Node | null): void }).moveBefore(el, before)
  else into.insertBefore(el, before)
}
const spaceNames = { tight: 'Tight', standard: 'Standard', roomy: 'Roomy' }

// Each choice is a rule in one style sheet, so it holds through every redraw and changes nothing until
// something is chosen. Kept for each Ship on this Mac.
export function customizing(root: HTMLElement, port: { ship(): string; read(): Promise<string>; save(value: string): Promise<boolean>; changed(fn: (value: string) => void): () => void }) {
  const sheet = new CSSStyleSheet()
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  // Null once what he chose is saved.
  let kept = '', unsaved: Arrangements | null = null, saving: Promise<boolean> | undefined, chosen: { screen: Screen; section: Section } | undefined
  const all = () => unsaved ?? arrangements(kept)
  const mine = (screen: Screen): Arrangement => all()[port.ship()]?.[screen.id] ?? { parts: {} }
  const within = (screen: Screen, s: Section) => `.development ${screen.at} ${s.at}`

  // Home's sections are put in his order in the page itself, so the keys and a reader meet them in it.
  // The briefing draws its own; Pages and the crew's duties stand after it until he moves something.
  function settle(home: Screen, order?: string[]) {
    const brief = root.querySelector<HTMLElement>('[data-home-brief]')
    if (!brief) return
    const rank = (id: string) => order?.includes(id) ? order.indexOf(id) : 99
    const all = home.sections.filter(s => !s.fixed).sort((a, b) => rank(a.id) - rank(b.id)).map(s => element(home, s)).filter(el => el !== null)
    const own = (el: HTMLElement) => el.matches('[data-home-pages],[data-home-duties]')
    if (!order) for (const el of all.filter(own).reverse()) if (brief.contains(el)) moveTo(brief.parentElement!, el, brief.nextSibling)
    const row = order ? all : all.filter(el => !own(el))
    if (row.some((el, i) => el !== [...brief.children].filter(x => row.includes(x as HTMLElement))[i])) for (const el of row) moveTo(brief, el, null)
  }
  function draw() {
    const rules: string[] = [], tokens = getComputedStyle(root), moved: string[] = []
    for (const screen of screens) {
      const { order, parts } = mine(screen)
      if (screen.id === 'home') settle(screen, order)
      else if (order) {
        moved.push(screen.id)
        order.forEach((id, i) => { const s = screen.sections.find(x => x.id === id); if (s && !s.fixed) rules.push(`${within(screen, s)}{order:${i + 1}}`) })
        if (screen.id === 'voyage' && beside(screen, order[0])) moved.push('side-first')
      }
      for (const s of screen.sections) {
        const look = parts[s.id]
        if (!look) continue
        const at = within(screen, s)
        if (look.hide && !s.always) rules.push(`${at}{display:none !important}`)
        if (look.size) rules.push(`${at}{zoom:${look.size / 100}}`)
        if (look.space) {
          // The room around things, not the small gaps between a mark and its words.
          const by = look.space === 'tight' ? 0.5 : 1.5, names = ['--desk-row', '--home-row', ...screen.id === 'sidebar' ? [] : [8, 10, 12, 14, 16, 24].map(n => '--talk-space-' + n)]
          rules.push(`${at}{${names.map(n => `${n}:calc(${tokens.getPropertyValue(n)} * ${n.endsWith('-row') ? (by + 3) / 4 : by})`).join(';')}}`)
        }
      }
    }
    if (chosen) rules.push(`${within(chosen.screen, chosen.section)}{outline:var(--pref-ring) solid var(--attention);outline-offset:var(--talk-space-6);scroll-margin-top:var(--talk-space-16);border-radius:var(--r-sm)}`)
    sheet.replaceSync(rules.join('\n'))
    if (moved.length) root.dataset.arranged = moved.join(' ')
    else delete root.dataset.arranged
  }
  // The newest choice is the one kept. What he sees changes at once.
  async function keep(next: Arrangements) {
    unsaved = next
    draw()
    if (saving) return saving
    saving = (async () => {
      for (;;) {
        const now: Arrangements = unsaved!
        const text = JSON.stringify(now) === '{}' ? '' : JSON.stringify(now)
        if (!await port.save(text).catch(() => false)) return false
        kept = text
        if (unsaved === now) { unsaved = null; draw(); return true }
      }
    })().finally(() => { saving = undefined })
    return saving
  }
  function change(screen: Screen, to: Arrangement | undefined) {
    const next = structuredClone(all()), ship = next[port.ship()] ?? {}
    if (to && (to.order || Object.keys(to.parts).length)) ship[screen.id] = to
    else delete ship[screen.id]
    if (Object.keys(ship).length) next[port.ship()] = ship
    else delete next[port.ship()]
    return keep(next)
  }
  function look(screen: Screen, s: Section, edit: Look) {
    const now = structuredClone(mine(screen)), next: Look = { ...now.parts[s.id], ...edit }
    for (const k of Object.keys(next) as (keyof Look)[]) if (next[k] === undefined) delete next[k]
    if (Object.keys(next).length) now.parts[s.id] = next
    else delete now.parts[s.id]
    return change(screen, now)
  }

  // A Voyage's sections stand in two columns. The one whose section comes first in the order is on the left.
  const beside = (screen: Screen, id: string) => { const s = screen.sections.find(x => x.id === id); return !!s && !!element(screen, s)?.closest('[data-side]') }
  const element = (screen: Screen, s: Section) => root.querySelector<HTMLElement>(`${screen.at} ${s.at}`)
  // Those this screen has now, as they stand on it. One he hid is still here to bring back.
  function present(screen: Screen) {
    const { order = [] } = mine(screen)
    const rank = (s: Section) => s.fixed ? -1 : order.includes(s.id) ? order.indexOf(s.id) : order.length ? order.length : 0
    return screen.sections.filter(s => { const el = element(screen, s); return el && !el.hidden && el.childElementCount > 0 }).sort((a, b) => rank(a) - rank(b))
  }
  // The section on either side that this one can change places with, and what that is called.
  function moves(screen: Screen, s: Section) {
    if (s.fixed) return []
    const row = present(screen).filter(x => !x.fixed), side = screen.id === 'voyage' && getComputedStyle(element(screen, s)!.parentElement!).gridTemplateColumns.trim().split(/\s+/).length > 1
    const own = beside(screen, s.id), near = row.filter(x => beside(screen, x.id) === own), far = row.filter(x => !near.includes(x))
    // The columns change places whole.
    const left = near.includes(row[0]), across = side && far.length ? [{ name: 'Move left', to: left ? undefined : [...near, ...far] }, { name: 'Move right', to: left ? [...far, ...near] : undefined }] : []
    const set = side ? near : row, i = set.indexOf(s)
    if (set.length < 2) return across
    const swap = (by: number) => {
      let j = i + by
      while (set[j] && mine(screen).parts[set[j].id]?.hide) j += by
      const other = set[j]
      return other && row.map(x => x === s ? other : x === other ? s : x)
    }
    return [{ name: 'Move up', to: swap(-1) }, { name: 'Move down', to: swap(1) }, ...across]
  }

  // The section an element is in, on a screen that has any.
  function at(hit: Element): { screen: Screen; section?: Section } | undefined {
    for (const screen of screens) {
      const place = hit.closest(screen.id === 'home' ? '.home-brief' : screen.id === 'voyage' ? '[data-journal=ready]:not([data-view])' : 'nav')
      if (!place) continue
      const section = screen.sections.find(s => { const el = element(screen, s); return el?.contains(hit) })
      if (present(screen).length) return { screen, section }
    }
  }

  function open(hit: Element, back?: HTMLElement) {
    const from = at(hit)
    if (!from) return
    const { screen } = from, { box, title, body, foot } = sidePanel(root, 'Customize ' + screen.name, back)
    box.dataset.customize = ''
    const said = node('span')
    said.setAttribute('role', 'status')
    const all = press('Reset ' + screen.name, () => act(() => change(screen, undefined), 'footer button'))
    foot.append(said, all)
    let section = from.section ?? present(screen)[0]
    // The pressed control keeps the keys through the redraw.
    function act(run: () => Promise<boolean>, focus: string) {
      const done = run()
      paint()
      const next = box.querySelector<HTMLButtonElement>(focus)
      if (next && !next.disabled) next.focus()
      else (box.querySelector<HTMLElement>('[aria-expanded=true]') ?? title).focus()
      place(true)
      void done.then(ok => { said.textContent = ok ? '' : 'This couldn’t be saved, and lasts until Marlotte quits.' })
    }
    function controls(s: Section) {
      const el = node('div', '', 'customizeControls'), now = mine(screen).parts[s.id] ?? {}, size = now.size ?? 100
      const line = (name: string, ...what: HTMLElement[]) => {
        const row = node('div'), group = node('div')
        group.setAttribute('role', 'group')
        group.setAttribute('aria-label', name)
        group.append(...what)
        row.append(node('span', name), group)
        el.append(row)
      }
      const places = moves(screen, s)
      if (places.length) line('Place', ...places.map(({ name, to }) => {
        const b = press(name, () => act(() => change(screen, { ...structuredClone(mine(screen)), order: to!.map(x => x.id) }), `[data-act="${name}"]`))
        b.dataset.act = name
        b.disabled = !to
        return b
      }))
      const step = (by: number, name: string, mark: string) => {
        const next = size + by, b = press(mark, () => act(() => look(screen, s, { size: next === 100 ? undefined : next }), `[data-act="${name}"]`))
        b.setAttribute('aria-label', name)
        b.dataset.act = name
        b.disabled = next < sectionSizes.min || next > sectionSizes.max
        return b
      }
      const value = node('output', size + '%')
      line('Size', step(-sectionSizes.step, 'Smaller', '−'), value, step(sectionSizes.step, 'Larger', '+'))
      line('Spacing', ...(['tight', 'standard', 'roomy'] as const).map(x => {
        const b = press(spaceNames[x], () => act(() => look(screen, s, { space: x === 'standard' ? undefined : x }), `[data-act=${x}]`))
        b.dataset.act = x
        b.setAttribute('aria-pressed', String((now.space ?? 'standard') === x))
        return b
      }))
      return el
    }
    function paint() {
      const list = node('ul')
      for (const s of present(screen)) {
        const li = node('li'), on = s === section, hidden = !!mine(screen).parts[s.id]?.hide && !s.always, b = press(s.name, () => { section = s; paint(); box.querySelector<HTMLElement>('[aria-expanded=true]')!.focus(); element(screen, s)?.scrollIntoView({ block: 'nearest' }); place(true) })
        b.setAttribute('aria-expanded', String(on))
        b.toggleAttribute('data-hidden', hidden)
        const row = node('div')
        row.append(b)
        if (!s.always) {
          const eye = press(hidden ? 'Show' : 'Hide', () => act(() => { section = s; return look(screen, s, { hide: hidden ? undefined : true }) }, `[data-eye=${s.id}]`))
          eye.dataset.eye = s.id
          eye.setAttribute('aria-label', (hidden ? 'Show ' : 'Hide ') + s.name)
          row.append(eye)
        }
        li.append(row)
        if (on && !hidden) li.append(controls(s))
        list.append(li)
      }
      body.replaceChildren(list)
      all.disabled = !mine(screen).order && !Object.keys(mine(screen).parts).length
      chosen = section ? { screen, section } : undefined
      draw()
    }
    // Beside the section and never on it, where there is room. It moves only once it would cover it.
    function place(keep = false) {
      const el = element(screen, section), r = el && shown(el) ? el.getBoundingClientRect() : undefined
      if (innerWidth < 768) return el?.scrollIntoView({ block: 'start' })
      const main = root.querySelector('main')!.getBoundingClientRect(), { width: w, height: h } = box.getBoundingClientRect(), gap = 16, right = main.right - w - gap, low = innerHeight - h - gap
      if (!r) return
      const over = (x: number, y: number) => Math.max(0, Math.min(x + w, r.right + 8) - Math.max(x, r.left - 8)) * Math.max(0, Math.min(y + h, r.bottom + 8) - Math.max(y, r.top - 8))
      const now = box.getBoundingClientRect()
      if (keep && !over(now.x, now.y)) return
      const beside = Math.max(gap, Math.min(r.top, low)), along = Math.max(gap, Math.min(r.left, right))
      const spots = [[r.right + gap, beside], [r.left - gap - w, beside], [along, r.bottom + gap], [along, r.top - gap - h], [right, low], [right, main.top + gap], [gap, low]]
        .filter(([x, y]) => x >= gap && x <= right && y >= gap && y <= low)
      const [x, y] = spots.sort((a, b) => over(a[0], a[1]) - over(b[0], b[1]))[0] ?? [right, gap]
      Object.assign(box.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' })
    }
    // The screen can redraw, or be left, while this is open.
    const seen = () => present(screen).map(s => s.id).join()
    let last = seen()
    const watch = new MutationObserver(() => {
      if (!root.querySelector(screen.at) || !shown(root.querySelector(screen.at)!)) return box.close()
      const now = seen()
      if (now !== last && !box.contains(document.activeElement)) { last = now; paint() }
    })
    watch.observe(root.querySelector('main')!, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] })
    box.addEventListener('close', () => { watch.disconnect(); chosen = undefined; draw() })
    paint()
    place()
    title.focus()
  }
  // For a command, which can be given anywhere: what is pointed at, else the screen, else the sidebar.
  const here = (hit: Element) => [hit, ...screens.flatMap(s => [...root.querySelectorAll(s.at)])].find(el => shown(el) && at(el))
  const shows = (value: string) => { kept = value; draw() }
  port.changed(shows)
  void port.read().then(shows).catch(() => {})
  return { at, open, draw, here }
}
