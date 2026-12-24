import { called, writer, concerning, deckFacts, kindName, lasted, leftOut, linked, size, summary, type Entry, type SessionRow } from '../components/deck'
import { icon } from '../components/module-menu'
import { person, when, type JournalView } from '../components/journal'
import type { CrewView } from '../components/crew-conversation'
import type { PagesPort } from '../application/page-editor'
import { node, press } from './reports'
import { ready, screenOf, type Thing } from './things'

type Trouble = 'unreachable' | 'outdated' | 'unavailable' | 'none'
type Health = { app: { build: string; profile: string; pid: number; runtime: string; engineHome: string | null; folder: string; uptime: number; memory: number }
  ms: number; log: string[] | null; did: string[] } & ({ state: Trouble } | { state: 'ok'; status: Record<string, unknown> & { version: string; home: string; pid: number; uptime_ms: number; database_bytes: number; attachment_bytes: number; schema?: number; fleetd_sha256?: string; cursor: unknown } })
type About = { model?: string; mode?: string; folder?: string; branch?: string; version?: string }
type Span = { state: 'ok'; session: string; about: About; size: number; written: string; from: number; to: number; rows: SessionRow[] }
export type DeckPort = {
  records(voyage: string): Promise<{ state: 'ok'; entries: Entry[]; partial: boolean } | { state: Trouble }>
  engine(): Promise<Health>
  sessions(): Promise<string[]>
  session(role: string, span?: { after?: number; before?: number }): Promise<Span | { state: 'none' } | { state: 'missing' | 'replaced'; session: string }>
  entry(role: string, at: number): Promise<{ state: 'ok'; text: string; left: number } | { state: 'missing' }>
}
const trouble: Record<Trouble, string> = { unreachable: 'The Engine isn’t answering. This tries again by itself.', outdated: 'This Engine is older than the app and can’t give this.',
  unavailable: 'The Engine’s answer couldn’t be read.', none: 'This window has no Engine.' }
const modes: Record<string, string> = { default: 'Asks first', acceptEdits: 'Edits allowed', plan: 'Planning', auto: 'Auto', bypassPermissions: 'Never asks' }
const TABS = ['Records', 'Session', 'Engine'] as const
type Tab = typeof TABS[number]
const FILTERS = ['All', 'Talk', 'Tools', 'Files', 'Raw'] as const
const precise = (iso: string | undefined) => iso ? new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : ''
const flat = (s = '') => s.replace(/\s+/g, ' ').trim()
const pre = (text: string, name: string) => {
  const el = node('pre', text)
  el.tabIndex = 0
  el.setAttribute('aria-label', name)
  return el
}
// Names and values. An absent value is said, never left blank.
function facts(rows: [string, string | HTMLElement | undefined][]) {
  const dl = node('dl')
  for (const [name, value] of rows) {
    const dd = node('dd')
    if (value) dd.append(value)
    else { dd.textContent = 'Not recorded'; dd.dataset.quiet = '' }
    dl.append(node('dt', name), dd)
  }
  return dl
}

// The same thing as the machine keeps it, beside the screen. It stays while the owner moves around,
// and moves with them unless they keep it on one thing.
export function deck(root: HTMLElement, port: DeckPort, at: { view(): JournalView | null; step(): string | undefined; crew(): CrewView | undefined; page?: PagesPort['read'] }) {
  let shut: (() => void) | undefined, tab: Tab = 'Records', show: ((thing: Thing) => void) | undefined

  function open(first: Thing, back?: HTMLElement) {
    if (show) return show(first)
    let thing = first, screen = screenOf(root, at.view(), at.step()).key, follow = true, whole = false
    const box = node('aside', '', 'deck'), head = node('header'), title = node('h2', 'Below Deck'), on = node('p', '', 'deckOn'), body = node('div', '', 'deckBody')
    box.setAttribute('aria-label', 'Below Deck')
    title.tabIndex = -1
    const stay = press('Keep on this', () => { follow = !follow; screen = screenOf(root, at.view(), at.step()).key; paintHead() })
    const close = press('', () => shut?.())
    close.setAttribute('aria-label', 'Close Below Deck')
    close.innerHTML = icon('close')
    head.append(title, stay, close)
    const tabs = node('div', '', 'deckTabs')
    tabs.setAttribute('role', 'tablist')
    tabs.setAttribute('aria-label', 'Below Deck')
    for (const name of TABS) {
      const b = press(name, () => choose(name))
      b.setAttribute('role', 'tab')
      b.id = 'deck-' + name.toLowerCase()
      tabs.append(b)
    }
    tabs.onkeydown = e => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
      if (!step) return
      e.preventDefault()
      choose(TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length])
      tabs.querySelector<HTMLElement>('[aria-selected=true]')!.focus()
    }
    body.setAttribute('role', 'tabpanel')
    box.append(head, on, tabs, body)

    function paintHead() {
      on.textContent = thing.name
      stay.setAttribute('aria-pressed', String(!follow))
      for (const b of tabs.children) {
        const mine = b.textContent === tab
        b.setAttribute('aria-selected', String(mine))
        ;(b as HTMLElement).tabIndex = mine ? 0 : -1
      }
      body.setAttribute('aria-labelledby', 'deck-' + tab.toLowerCase())
    }
    // What the shown tab does each second, and the page it is on. A new one replaces it.
    let tick: () => void | Promise<void> = () => {}, busy = false, turn = 0
    function choose(next: Tab) { tab = next; paint() }
    function paint() {
      paintHead()
      turn++
      busy = false
      body.replaceChildren()
      body.scrollTop = 0
      tick = tab === 'Records' ? records() : tab === 'Session' ? session() : engine()
      void beat()
    }
    async function beat() {
      if (busy) return
      const mine = turn
      busy = true
      try { await tick() } catch { if (mine === turn && !body.childElementCount) body.append(node('p', 'This couldn’t be read. It’s tried again.', 'failed')) }
      if (mine === turn) busy = false
    }

    function records() {
      const slug = ['step', 'decision', 'handback', 'voyage'].includes(thing.kind) ? thing.key.split(':')[1] : undefined
      if (thing.kind === 'page') return pageRecords(thing.key.split(':')[1])
      const about = thing, mine = turn
      let shown = '', trail: string[] = [], all: Entry[] = [], from: string | undefined, partial = false
      const voyages = () => at.view()?.voyages ?? []
      const missions = about.kind === 'mission' ? voyages().filter(v => v.scope === 'mission:' + about.key.split(':')[1]) : []
      const which = () => slug ?? (from && missions.some(v => v.slug === from) ? from : about.kind === 'mission' ? missions[0]?.slug : ready(at.view())?.voyage.slug)
      const line = (e: Entry) => {
        const li = node('li'), b = press('', () => go(e.id)), text = node('span', summary(e, all)), foot = node('small')
        b.dataset.entry = e.id
        b.append(node('strong', kindName(e.kind)), text)
        const replaced = all.some(x => x.supersedes === e.id)
        foot.append(node('code', '#' + e.seq), ` ${writer(e.caller)} · ${when(e.recorded_at)}${replaced ? ' · replaced' : ''}`)
        b.toggleAttribute('data-replaced', replaced)
        b.append(foot)
        li.append(b)
        return li
      }
      const list = (entries: Entry[]) => { const ul = node('ul', '', 'deckList'); ul.append(...entries.map(line)); return ul }
      function go(id: string) { trail.push(id); draw(true) }
      function draw(moved = false) {
        const top = body.scrollTop, parts: Node[] = [], entry = all.find(e => e.id === trail.at(-1))
        if (entry) {
          const back = press('', () => { const was = trail.pop(); draw(true); body.querySelector<HTMLElement>(`[data-entry="${CSS.escape(was!)}"]`)?.focus() })
          back.innerHTML = icon('back')
          back.append(trail.length > 1 ? 'Back' : 'All records')
          back.dataset.deckBack = ''
          const { to, from } = linked(entry, all), missing = leftOut(entry), by = all.find(x => x.supersedes === entry.id)
          parts.push(back, node('h3', `${kindName(entry.kind)} #${entry.seq}`), node('p', summary(entry, all), 'deckWords'), facts([['Written by', writer(entry.caller)],
            ['Written', when(entry.recorded_at)], ...(entry.occurred_at !== entry.recorded_at ? [['Happened', when(entry.occurred_at)] as [string, string]] : []),
            ['Caller', entry.trust === 'authenticated' ? 'Proven to the Engine' : 'As it named itself'], ['Kept as', entry.level],
            ...(by ? [['Replaced by', '#' + by.seq] as [string, string]] : []), ...(missing.length ? [['Not recorded', missing.join(', ')] as [string, string]] : [])]))
          if (to.length) parts.push(node('h3', 'Points to'), list(to))
          if (from.length) parts.push(node('h3', 'Pointed to by'), list(from))
          if (entry.refs?.length) parts.push(node('h3', 'Evidence'), facts(entry.refs.map(r => [r.kind, node('code', r.id)])))
          parts.push(node('h3', 'Raw entry'), pre(JSON.stringify(entry, null, 2), 'Raw entry'))
        } else {
          const id = about.key.split(':').at(-1)!, narrow = ['step', 'decision', 'handback', 'role'].includes(about.kind)
          const some = narrow ? concerning(all, about.kind, id) : all, entries = narrow && !whole ? some : all
          if (missions.length > 1) {
            const pick = node('select')
            pick.setAttribute('aria-label', 'Voyage')
            for (const v of missions) pick.add(new Option(v.title, v.slug, false, v.slug === which()))
            pick.onchange = () => { from = pick.value; mark = ''; void beat() }
            parts.push(pick)
          }
          const v = ready(at.view())
          // Anything else has no records of its own, so these are its Voyage's.
          if (!narrow && v?.voyage.slug === which()) {
            const said = new Map(deckFacts(v!, { kind: about.kind }))
            parts.push(facts([['Status', said.get('Voyage status')], ...(about.kind === 'voyage' ? [] : [['Voyage', v!.voyage.title] as [string, string]]), ['Plan', v!.revision === undefined ? undefined : 'Revision ' + v!.revision]]))
          }
          if (narrow && !whole && about.kind !== 'handback' && v?.voyage.slug === which()) parts.push(facts(deckFacts(v!, { kind: about.kind, ...(about.kind === 'step' ? { step: id } : about.kind === 'role' ? { role: id } : { decision: id }) })
            // The handback itself is in the list below, by its number.
            .filter(([k, value]) => !(k === 'Handback' && value !== 'None') && !['Module', 'Read', 'Voyage', 'Voyage status', 'Revision', 'Step', 'Step source', 'Decision', 'Decision source'].includes(k))))
          if (narrow) {
            const both = node('div', '', 'deckFilters')
            both.setAttribute('role', 'group')
            both.setAttribute('aria-label', 'Records shown')
            for (const [name, on] of [[`This ${about.kind} (${some.length})`, false], [`Whole Voyage (${all.length})`, true]] as const) {
              const b = press(name, () => { whole = on; draw(true); body.querySelector<HTMLElement>('[data-deck-filters] [aria-pressed=true]')?.focus() })
              b.setAttribute('aria-pressed', String(whole === on))
              both.append(b)
            }
            parts.push(both)
          }
          if (partial) parts.push(node('p', `Only the first ${all.length} records are here.`, 'quiet'))
          parts.push(entries.length ? list([...entries].reverse()) : node('p', 'Nothing is recorded about this yet.', 'quiet'))
        }
        body.replaceChildren(...parts)
        body.scrollTop = moved ? 0 : top
        if (moved) body.querySelector<HTMLElement>('[data-deck-back]')?.focus({ preventScroll: true })
      }
      let mark = '', read = 0
      return async () => {
        const of = which()
        if (!of) { if (shown !== 'none') { shown = 'none'; body.replaceChildren(node('p', about.kind === 'mission' ? 'This Mission has no Voyage, so nothing is recorded for it.' : 'No Voyage is open, so there are no records to show.', 'quiet')) } return }
        // A Voyage's row changes with each entry. Without one, look again now and then.
        const row = JSON.stringify([of, voyages().find(v => v.slug === of)?.recorded])
        if (row === mark && Date.now() - read < 10_000) return
        const got = await port.records(of)
        if (mine !== turn) return
        mark = row
        read = Date.now()
        if (got.state !== 'ok') {
          mark = ''
          if (all.length) return
          shown = got.state
          body.replaceChildren(node('p', trouble[got.state], 'failed'))
          return
        }
        const next = JSON.stringify(got.entries)
        if (next === shown) return
        shown = next
        all = got.entries
        partial = got.partial
        draw()
      }
    }

    // A Page's records are its saved versions.
    function pageRecords(id: string) {
      const mine = turn
      let last = -1, read = 0
      return async () => {
        // Each question leaves a receipt in the Engine.
        if (Date.now() - read < 10_000) return
        read = Date.now()
        if (!at.page) { if (last === -1) { last = -2; body.append(node('p', 'This window can’t read Pages.', 'quiet')) } return }
        const got = await at.page(id)
        if (mine !== turn) return
        if (got.state !== 'ok') { if (last < 0) { last = -2; body.replaceChildren(node('p', 'The Engine has no saved version of this Page. A draft is only on this Mac.', 'quiet')) } return }
        const { version } = got
        if (version.revision === last) return
        last = version.revision
        const list = node('ul', '', 'deckLog')
        for (let n = last; n > Math.max(0, last - 50); n--) {
          const li = node('li'), fold = node('details'), top = node('summary')
          top.append(node('strong', 'Version ' + n), node('span', n === last ? flat(version.title) : ''))
          fold.append(top)
          fold.addEventListener('toggle', async () => {
            if (!fold.open || fold.childElementCount > 1) return
            const one = n === last ? got : await at.page!(id, n)
            if (fold.childElementCount === 1) fold.append(one.state === 'ok' ? pre(JSON.stringify(one.version, null, 2), 'Raw version ' + n) : node('p', 'The Engine didn’t give this version.', 'failed'))
          })
          li.append(fold)
          list.append(li)
        }
        body.replaceChildren(facts([['Saved versions', String(last)], ['Paragraphs', String(version.paragraphs.length)], ['Who saved each', undefined]]), list)
      }
    }

    function session() {
      const mine = turn, crew = () => at.crew()?.roles ?? []
      const step = thing.kind === 'step' ? ready(at.view())?.steps.find(s => s.id === thing.key.split(':').at(-1)) : undefined
      const asked = thing.kind === 'role' ? thing.key.split(':')[1] : undefined, holder = step?.assignment?.holder.role ?? step?.role ?? undefined
      let role = asked ?? 'first-mate', filter: typeof FILTERS[number] = 'All', names: string[] | undefined, id = '', to = 0, from = 0, state = '', looked = 0
      let rows: SessionRow[] = []
      const info: About = {}, strip = node('div', '', 'deckState'), pick = node('select'), now = node('span'), about = node('details'), its = node('summary'), known = node('div'), filters = node('div', '', 'deckFilters'), log = node('ul', '', 'deckLog'), said = node('p', '', 'quiet')
      const earlier = press('Show earlier', () => void more())
      pick.setAttribute('aria-label', 'Whose session')
      pick.onchange = () => { role = pick.value; id = ''; void beat() }
      strip.append(pick, now)
      about.append(its, known)
      about.hidden = true
      filters.setAttribute('role', 'group')
      filters.setAttribute('aria-label', 'Entries shown')
      for (const f of FILTERS) {
        const b = press(f, () => { filter = f; draw() })
        filters.append(b)
      }
      body.append(strip, said, about, filters, earlier, log)

      const matches = (r: SessionRow) => filter === 'All' ? r.kind !== 'raw' : filter === 'Talk' ? ['you', 'says', 'thinks'].includes(r.kind) : filter === 'Tools' ? r.kind === 'tool' : filter === 'Files' ? false : true
      const results = () => new Map(rows.filter(r => r.kind === 'result').map(r => [r.use, r]))
      function row(r: SessionRow, done?: SessionRow) {
        const li = node('li'), fold = node('details'), top = node('summary'), end = node('small')
        li.dataset.at = r.at + ':' + (r.use ?? '')
        li.dataset.kind = r.kind
        const name = filter === 'Raw' ? r.name && r.kind === 'raw' ? r.name : r.kind : { you: 'You', says: person(role), thinks: 'Thinking', system: 'Claude Code', result: 'Result', tool: r.name, raw: r.name }[r.kind]
        const text = node(r.command ? 'code' : 'span', flat(r.file ? r.file.split('/').slice(-2).join('/') : r.text))
        top.append(node('strong', name ?? ''), text, end)
        const finish = (d?: SessionRow) => {
          const took = d?.time && r.time ? Date.parse(d.time) - Date.parse(r.time) : undefined
          end.textContent = r.kind !== 'tool' ? filter === 'Raw' ? size(r.size) : precise(r.time)
            : d ? [d.failed ? 'Failed' : '', d.added !== undefined ? `+${d.added} −${d.removed}` : '', took === undefined ? '' : lasted(took)].filter(Boolean).join(' · ') : 'Running'
          li.toggleAttribute('data-failed', !!d?.failed)
          li.toggleAttribute('data-running', r.kind === 'tool' && !d)
        }
        finish(done)
        fold.append(top)
        fold.addEventListener('toggle', () => {
          if (!fold.open || fold.childElementCount > 1) return
          const inside = node('div'), answer = results().get(r.use)
          if (r.kind === 'tool') {
            inside.append(facts([['Started', precise(r.time)], ...(r.file ? [['File', node('code', r.file)] as [string, HTMLElement]] : [])]))
            if (r.command) inside.append(pre(r.text ?? '', 'Command'))
            if (answer?.text?.trim()) inside.append(node('h3', answer.failed ? 'What went wrong' : 'What came back'), pre(answer.text, 'Result'))
          } else if (r.text) inside.append(node('p', r.text, 'deckWords'))
          const raw = (label: string, x: SessionRow) => {
            const b = press(label, async () => {
              b.disabled = true
              const got = await port.entry(role, x.at).catch(() => ({ state: 'missing' as const }))
              b.replaceWith(got.state === 'ok' ? pre(got.text + (got.left ? `\n… ${got.left} more characters in the file` : ''), label) : node('p', 'This entry isn’t in the file any more.', 'failed'))
            })
            return b
          }
          const does = node('div', '', 'does')
          does.append(raw('Raw entry', r))
          if (answer && r.kind === 'tool') does.append(raw('Raw result', answer))
          inside.append(does)
          fold.append(inside)
          if (r.kind === 'raw') does.querySelector('button')!.click()
        })
        li.append(fold)
        return Object.assign(li, { finish })
      }
      function fileRows() {
        const files = new Map<string, { read: number; changed: number; added: number; removed: number }>(), ends = results()
        for (const r of rows) if (r.kind === 'tool' && r.file) {
          const f = files.get(r.file) ?? { read: 0, changed: 0, added: 0, removed: 0 }, d = ends.get(r.use)
          if (d?.added !== undefined) { f.changed++; f.added += d.added; f.removed += d.removed ?? 0 } else if (!d?.failed) f.read++
          files.set(r.file, f)
        }
        return [...files].map(([file, f]) => {
          const li = node('li'), cut = file.lastIndexOf('/') + 1, p = node('p')
          p.append(node('strong', file.slice(cut)), node('code', file.slice(0, cut)), node('small', [f.changed ? `changed ${f.changed}×, +${f.added} −${f.removed}` : '', f.read ? `opened ${f.read}×` : ''].filter(Boolean).join(' · ')))
          li.append(p)
          return li
        })
      }
      const live = new Map<string, ReturnType<typeof row>>()
      function draw() {
        for (const b of filters.children) b.setAttribute('aria-pressed', String(b.textContent === filter))
        live.clear()
        const ends = results()
        const all = filter === 'Files' ? fileRows() : rows.filter(matches).filter(r => filter === 'Raw' || r.kind !== 'result').map(r => { const li = row(r, ends.get(r.use)); if (r.use) live.set(r.use, li); return li })
        log.replaceChildren(...all)
        said.textContent = all.length ? '' : filter === 'Files' ? 'No files in the part shown.' : 'Nothing like that in the part shown.'
        earlier.hidden = from === 0
        body.scrollTop = body.scrollHeight
      }
      function add(next: SessionRow[]) {
        const end = body.scrollHeight - body.scrollTop - body.clientHeight < 40
        rows.push(...next)
        if (filter === 'Files') log.replaceChildren(...fileRows())
        else for (const r of next) {
          if (r.kind === 'result') live.get(r.use!)?.finish(r)
          if (!matches(r) || (r.kind === 'result' && filter !== 'Raw')) continue
          const li = row(r)
          if (r.use) live.set(r.use, li)
          li.dataset.new = ''
          log.append(li)
        }
        if (log.childElementCount) said.textContent = ''
        // New entries stay in sight, unless he has scrolled up to read.
        if (end) body.scrollTop = body.scrollHeight
      }
      async function more() {
        earlier.disabled = true
        const got = await port.session(role, { before: from }).catch(() => undefined)
        earlier.disabled = false
        if (mine !== turn || got?.state !== 'ok' || got.session !== id) return
        const below = body.scrollHeight - body.scrollTop
        rows = [...got.rows, ...rows]
        from = got.from
        draw()
        body.scrollTop = body.scrollHeight - below
      }
      function status(got?: Span) {
        const r = crew().find(r => r.name === role)
        now.textContent = !r ? 'State not known' : r.busy ? 'Working' : r.running ? 'Waiting for a message' : 'Not running'
        now.toggleAttribute('data-busy', !!r?.busy)
        if (!got) return
        Object.assign(info, got.about)
        const words = [['Model', info.model], ['Permissions', info.mode && (modes[info.mode] ?? info.mode)], ['Folder', info.folder && node('code', info.folder)], ['Branch', info.branch], ['Claude Code', info.version],
          ['Session', node('code', got.session)], ['Its record', size(got.size)]] as [string, string | HTMLElement | undefined][]
        its.textContent = [info.model, info.mode && (modes[info.mode] ?? info.mode), info.branch].filter(Boolean).join(' · ') || 'About this session'
        known.replaceChildren(facts(words))
        about.hidden = false
      }
      const nothing = (words: string) => {
        about.hidden = true
        log.replaceChildren()
        filters.hidden = earlier.hidden = true
        said.textContent = words
      }
      return async () => {
        if (!names || Date.now() - looked > 5000) {
          const first = !names
          names = await port.sessions()
          looked = Date.now()
          if (mine !== turn) return
          // On a step, whoever holds it, when they have a session here.
          if (first && holder && names.includes(holder)) role = holder
          // Someone with no session of their own is still a choice when they were asked for.
          const all = [...new Set([...names, role, ...crew().map(r => r.name)])]
          if (all.join() !== [...pick.options].map(o => o.value).join()) pick.replaceChildren(...all.map(n => new Option(person(n), n, false, n === role)))
        }
        const of = role, got = await port.session(of, id ? { after: to } : undefined)
        if (mine !== turn || of !== role) return
        if (got.state !== 'ok') {
          status()
          if (state !== got.state + of) {
            nothing(got.state === 'none' ? `${person(of)} has no session on this Mac yet. Write to ${person(of)} and it shows here.` : 'A session is named, but Claude Code’s record of it isn’t on this Mac.')
            state = got.state + of
          }
          id = ''
          return
        }
        if (got.session !== id) {
          id = got.session
          rows = got.rows
          from = got.from
          for (const k of Object.keys(info)) delete info[k as keyof About]
          filters.hidden = false
          state = ''
          status(got)
          draw()
        } else {
          if (got.rows.length) { status(got); add(got.rows) } else status()
        }
        to = got.to
      }
    }

    function engine() {
      const mine = turn, state = node('div', '', 'deckState'), said = node('span'), took = node('small'), its = node('div'), app = node('div')
      const logs = (['Engine log', 'What the app just did'] as const).map(name => { const el = node('details'), text = pre('', name); el.append(node('summary', name), text); return { el, text } })
      state.append(said, took)
      let last = 0
      return async () => {
        // Each question leaves a receipt in the Engine.
        if (Date.now() - last < 10_000) return
        const got = await port.engine()
        if (mine !== turn) return
        last = Date.now()
        if (!body.childElementCount) body.append(state, its, node('h3', 'This app'), app, ...logs.map(l => l.el))
        said.textContent = got.state === 'ok' ? 'Connected' : got.state === 'none' ? 'No Engine' : got.state === 'unreachable' ? 'Not answering' : 'Can’t be read'
        said.toggleAttribute('data-bad', got.state !== 'ok')
        took.textContent = got.state === 'ok' ? `answered in ${got.ms} ms` : 'asked ' + precise(new Date().toISOString())
        if (got.state === 'ok') {
          const s = got.status
          its.replaceChildren(facts([['Version', s.version], ['Running for', lasted(s.uptime_ms)], ['Process', String(s.pid)], ['Program', s.fleetd_sha256 && node('code', s.fleetd_sha256.slice(0, 12))],
            ['Records', size(s.database_bytes)], ['Attachments', size(s.attachment_bytes)], ['Storage format', s.schema === undefined ? undefined : String(s.schema)],
            ['Newest event', node('code', typeof s.cursor === 'object' ? JSON.stringify(s.cursor) : String(s.cursor))], ['Home', node('code', s.home)]]))
        } else its.replaceChildren(node('p', trouble[got.state], 'quiet'))
        const a = got.app
        app.replaceChildren(facts([['Build', node('code', a.build.slice(0, 12))], ['Running for', lasted(a.uptime)], ['Process', String(a.pid)], ['Memory', size(a.memory)], ['Electron', a.runtime], ['Folder', node('code', a.folder)]]))
        ;[got.log, got.did].forEach((lines, i) => {
          const { el, text } = logs[i], words = lines?.length ? lines.join('\n') : i ? 'Nothing yet.' : lines ? 'The log is empty.' : 'There is no Engine log this app can read.'
          if (text.textContent === words) return
          const end = text.scrollHeight - text.scrollTop - text.clientHeight < 30
          text.textContent = words
          if (end || !el.open) text.scrollTop = text.scrollHeight
        })
      }
    }

    const timer = setInterval(() => {
      const here = screenOf(root, at.view(), at.step())
      if (follow && here.key !== screen) {
        screen = here.key
        if (here.key !== thing.key) { thing = here; whole = false; if (tab === 'Records' || (tab === 'Session' && here.kind === 'role')) paint(); else paintHead() }
      }
      if (!document.hidden) void beat()
    }, 1000)
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented || !box.contains(e.target as Node)) return
      e.preventDefault()
      e.stopPropagation()
      shut?.()
    }
    box.addEventListener('keydown', escape)
    show = next => { thing = next; whole = false; screen = screenOf(root, at.view(), at.step()).key; paint(); title.focus() }
    shut = () => {
      clearInterval(timer)
      turn++
      const held = box.contains(document.activeElement)
      box.remove()
      root.removeAttribute('data-below')
      shut = show = undefined
      if (held && back?.isConnected) back.focus({ preventScroll: true })
    }
    root.append(box)
    root.dataset.below = ''
    if (thing.kind === 'role') tab = 'Session'
    paint()
    title.focus()
  }
  return { open, toggle: (thing: Thing, back?: HTMLElement) => shut ? shut() : open(thing, back) }
}
