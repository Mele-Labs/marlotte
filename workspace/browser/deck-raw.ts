import type { Message, Standing } from '../components/about'
import { lasted, size, type Entry, type SessionRow } from '../components/deck'
import { person } from '../components/journal'
import type { CrewRole } from '../components/crew-conversation'
import { node, press } from './reports'
import { released } from './released'

export type Trouble = 'unreachable' | 'outdated' | 'unavailable' | 'none'
export type Health = { app: { build: string; profile: string; pid: number; runtime: string; engineHome: string | null; folder: string; uptime: number; memory: number }
  ms: number; log: string[] | null; did: string[] } & ({ state: Trouble } | { state: 'ok'; status: Record<string, unknown> & { version: string; home: string; pid: number; uptime_ms: number; database_bytes: number; attachment_bytes: number; schema?: number; fleetd_sha256?: string; cursor: unknown } })
type About = { model?: string; mode?: string; folder?: string; branch?: string; version?: string }
type Span = { state: 'ok'; session: string; about: About; size: number; written: string; from: number; to: number; rows: SessionRow[] }
export type DeckPort = {
  records(voyage: string): Promise<{ state: 'ok'; entries: Entry[]; partial: boolean; outside?: string[]; covers?: Record<string, string>; steps?: Standing } | { state: Trouble }>
  // A message as it can be shown: what looks like a secret is taken out.
  clean(message: Message): Promise<Message | null>
  // `here` asks the Engine nothing, and gives what this app has by itself.
  engine(here?: boolean): Promise<Health | (Omit<Health, 'state' | 'status'> & { state?: undefined })>
  sessions(): Promise<string[]>
  session(role: string, span?: { after?: number; before?: number }): Promise<Span | { state: 'none' } | { state: 'missing' | 'replaced'; session: string }>
  entry(role: string, at: number): Promise<{ state: 'ok'; text: string; left: number } | { state: 'missing' }>
}
export const trouble: Record<Trouble, string> = { unreachable: 'The Engine isn’t answering. This tries again by itself.', outdated: 'This Engine is older than the app and can’t give this.',
  unavailable: 'The Engine’s answer couldn’t be read.', none: 'This window has no Engine.' }
const modes: Record<string, string> = { default: 'Asks first', acceptEdits: 'Edits allowed', plan: 'Planning', auto: 'Auto', bypassPermissions: 'Never asks' }
const FILTERS = ['All', 'Talk', 'Tools', 'Files', 'Raw'] as const
const precise = (iso: string | undefined) => iso ? new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : ''
const flat = (s = '') => s.replace(/\s+/g, ' ').trim()
export const pre = (text: string, name: string) => {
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

// Claude Code's own record of a crew member's session, as it grows. What it did stays in sight at the end.
export function sessionLog(body: HTMLElement, scroll: () => HTMLElement, port: DeckPort, role: string, crew: () => CrewRole[]) {
  let filter: typeof FILTERS[number] = 'All', id = '', to = 0, from = 0, state = ''
  let rows: SessionRow[] = []
  const info: About = {}, strip = node('div', '', 'deckState'), now = node('span'), about = node('details'), its = node('summary'), known = node('div'), filters = node('div', '', 'deckFilters'), log = node('ul', '', 'deckLog'), said = node('p', '', 'quiet')
  const earlier = press('Show earlier', () => void more())
  strip.append(now)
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
  }
  function add(next: SessionRow[]) {
    const end = scroll().scrollHeight - scroll().scrollTop - scroll().clientHeight < 40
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
    if (end) scroll().scrollTop = scroll().scrollHeight
  }
  async function more() {
    earlier.disabled = true
    const got = await port.session(role, { before: from }).catch(() => undefined)
    earlier.disabled = false
    if (!body.isConnected || got?.state !== 'ok' || got.session !== id) return
    const below = scroll().scrollHeight - scroll().scrollTop
    rows = [...got.rows, ...rows]
    from = got.from
    draw()
    scroll().scrollTop = scroll().scrollHeight - below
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
    const got = await port.session(role, id ? { after: to } : undefined)
    if (!body.isConnected) return
    if (got.state !== 'ok') {
      status()
      if (state !== got.state) {
        nothing(got.state === 'none' ? `${person(role)} has no session on this Mac yet. Write to ${person(role)} and it shows here.` : 'A session is named, but Claude Code’s record of it isn’t on this Mac.')
        state = got.state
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

// How the Engine and this app are.
export function engineLog(body: HTMLElement, port: DeckPort, changed: () => string) {
  const state = node('div', '', 'deckState'), said = node('span'), took = node('small'), its = node('div'), app = node('div')
  const logs = (['Engine log', 'What the app just did'] as const).map(name => { const el = node('details'), text = pre('', name); el.append(node('summary', name), text); return { el, text } })
  state.append(said, took)
  let last = 0, mark = '', up = false
  return async () => {
    // Each question leaves a receipt in the Engine, so it is asked again only when something changed or it didn't answer.
    const now = changed(), here = now === mark && (up || Date.now() - last < 10_000), got = await port.engine(here).finally(released)
    if (!body.isConnected) return
    if (!here) { last = Date.now(); mark = now; up = got.state === 'ok' }
    if (!body.childElementCount) body.append(state, its, node('h3', 'This app'), app, ...logs.map(l => l.el))
    if (got.state) {
      said.textContent = got.state === 'ok' ? 'Connected' : got.state === 'none' ? 'No Engine' : got.state === 'unreachable' ? 'Not answering' : 'Can’t be read'
      said.toggleAttribute('data-bad', got.state !== 'ok')
      took.textContent = got.state === 'ok' ? `answered in ${got.ms} ms` : 'asked ' + precise(new Date().toISOString())
      if (got.state === 'ok') {
        const s = got.status
        its.replaceChildren(facts([['Version', s.version], ['Running for', lasted(s.uptime_ms)], ['Process', String(s.pid)], ['Program', s.fleetd_sha256 && node('code', s.fleetd_sha256.slice(0, 12))],
          ['Records', size(s.database_bytes)], ['Attachments', size(s.attachment_bytes)], ['Storage format', s.schema === undefined ? undefined : String(s.schema)],
          ['Newest event', node('code', typeof s.cursor === 'object' ? JSON.stringify(s.cursor) : String(s.cursor))], ['Home', node('code', s.home)]]))
      } else its.replaceChildren(node('p', trouble[got.state], 'quiet'))
    }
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
