import { about as aboutOf, takenOut, type About, type Message, type Change, type Join, type Known, type Saved, type Standing, type Words } from '../components/about'
import type { Entry } from '../components/deck'
import { icon, type Icon } from '../components/module-menu'
import { face as roleIcon, waitingRows, when, type JournalView } from '../components/journal'
import { crewGlyph, type CrewView } from '../components/crew-conversation'
import type { Report } from './reports'
import type { ListedPage, PagesPort } from '../application/page-editor'
import { engineLog, pre, sessionLog, trouble, type DeckPort, type Health, type Trouble } from './deck-raw'
import { released } from './released'
import { boxOf } from './note-mode'
import { node, press } from './reports'
import { find, leadsTo, messagePath, ready, screenOf, thingAt, voyageIn, type Thing } from './things'

export type { DeckPort } from './deck-raw'

// The panel: its widest, its widest over a Page, its tallest, its lowest under or over its thing, how far it stands from its thing,
// and the least it is in a narrow window when it has more to say.
const WIDE = 760, OVER_PAGE = 680, HIGH = 720, LOW = 320, GAP = 30, EDGE = 8, NARROW = 768, LEAST = 260
// A side of the map shows five. The changes show their latest three.
const JOINS = 5, CHANGES = 3
// The newest saved versions of a Page that are read at first, and how many more each time earlier ones are asked for.
// Each one read leaves a receipt in the Engine.
const VERSIONS = 4, MORE = 10
// How long until the Engine is asked again for what it didn't give.
const RETRY = 10_000
const ENGINE = 'engine'
type Read = { state: 'ok'; about: About; again?: true } | { state: 'none'; why: string; again?: true }
type Held = { entries: readonly Entry[]; steps?: Standing; mark: string; at: string; cut?: true }
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !!document.querySelector('[data-reduce=on]')
const narrow = () => innerWidth < NARROW

// What the Engine keeps about one thing, in a panel tied to it. A ring marks the thing and a short neck joins
// the two. It moves to whatever is pressed in it, and closes when he presses elsewhere unless he keeps it.
export function deck(root: HTMLElement, port: DeckPort, at: { view(): JournalView | null; step(): string | undefined; crew(): CrewView | undefined; page?: PagesPort['read']; pages?: PagesPort['latest']; listed?(): readonly ListedPage[] | undefined; ship?(): string; paragraph?(line: string): string | undefined; line?(paragraph: string): string | undefined; message?(role: string, id: string): Message | undefined; go(key: string): Promise<void>; turned?(open: boolean): void; naming?(page: string): Promise<Known['naming']>; notes?(): readonly Report[] }) {
  let shut: ((focus?: boolean) => void) | undefined, show: ((key: string) => void) | undefined
  // A saved version never changes, so one is read once.
  const versions = new Map<string, Map<number, Saved>>()

  // The nearest thing a record is kept of. A part of the screen is its Voyage's, or else the Engine itself.
  function keyOf(thing: Thing): string {
    const line = thing.kind === 'page' && thing.block && at.paragraph?.(thing.block)
    if (thing.message) return `message:${thing.key.split(':')[1]}:${thing.message}`
    if (line) return `block:${thing.key.split(':')[1]}:${line}`
    if (!['part', 'item', 'screen'].includes(thing.kind)) return thing.key
    const key = thing.key.startsWith('part:') ? thing.key.slice(5, thing.key.lastIndexOf(':')) : thing.key, [kind, a, b] = key.split(':')
    if (['voyage', 'step', 'role', 'page', 'mission'].includes(kind) && a) return key
    return kind === 'screen' && b ? 'voyage:' + b : ENGINE
  }
  // Where a thing is drawn now. A block is found by its own name.
  function spot(key: string, nav = false): HTMLElement | undefined {
    const [kind, a, b] = key.split(':')
    if (key === ENGINE) return
    if (kind === 'block') {
      const line = CSS.escape(at.line?.(b) ?? b)
      return [...root.querySelectorAll<HTMLElement>(['of', 'editor'].map(x => `[data-page-${x}="${CSS.escape(a)}"] [data-page-block="${line}"]`).join())].find(x => x.checkVisibility())
    }
    if (kind === 'message') return [...root.querySelectorAll<HTMLElement>(`[data-own="${CSS.escape(a)}"] li[data-id="${CSS.escape(b)}"]`)].find(x => x.checkVisibility())
    const el = find({ key, quote: '' }, root, at.view(), at.step())
    if (nav && el && !el.closest('nav')) {
      const same = [...root.querySelectorAll<HTMLElement>('nav [role=treeitem], nav li, nav button')].find(x => x.checkVisibility() && thingAt(x, root, at.view(), at.step()).key === key)
      if (same) return same
    }
    // A whole screen is marked by its title.
    return el?.matches('section, [data-page-editor], [data-page-of], [data-view], main *:has(h1)') ? [...el.querySelectorAll<HTMLElement>('h1,[aria-label="Page title"]')].find(x => x.checkVisibility()) ?? el : el
  }

  // `many` is how many of its versions are wanted. `fresh` asks for the newest again.
  async function pageKnown(id: string, fresh: boolean, many: number): Promise<Saved[] | Trouble | 'gone' | 'draft'> {
    if (!id.startsWith('pg_')) return 'draft'
    if (!at.page) return 'none'
    const kept = versions.get(id) ?? new Map<number, Saved>(), row = at.listed?.()?.find(p => p.page === id)
    if (fresh || !kept.size || !row || !kept.has(row.revision)) {
      const head = await at.page(id)
      if (head.state !== 'ok') return head.state === 'refused' ? 'gone' : head.state === 'unsupported' ? 'outdated' : 'unreachable'
      kept.set(head.version.revision, { version: head.version, by: head.by, at: head.at })
    }
    versions.set(id, kept)
    const last = Math.max(...kept.keys()), want = [...Array(Math.min(many, last)).keys()].map(n => last - n).concat(1).filter((n, i, all) => !kept.has(n) && all.indexOf(n) === i)
    for (let n = 0; n < want.length; n += 6) for (const got of await Promise.all(want.slice(n, n + 6).map(r => at.page!(id, r)))) if (got.state === 'ok') kept.set(got.version.revision, { version: got.version, by: got.by, at: got.at })
    return [...kept.values()].sort((a, b) => a.version.revision - b.version.revision)
  }
  // The notes on a block's Page, or on one message by its own name in the path to it.
  const notesOn = (key: string) => {
    const [kind, a, b] = key.split(':'), mine = kind === 'block' ? (n: Report) => n.key === 'page:' + a && !!n.quote : kind === 'message' ? (n: Report) => n.key === 'role:' + a && n.path.startsWith(messagePath(b)) : undefined
    return mine ? (at.notes?.() ?? []).filter(n => !n.draft && mine(n)) : []
  }
  const told = new Map<string, Held>()
  // Which writing of a Voyage the app has heard of.
  const markOf = (slug: string) => { const view = at.view(), row = view?.voyages?.find(v => v.slug === slug), on = ready(view)?.voyage; return JSON.stringify([row?.recorded, row?.status, on?.slug === slug && on.recorded]) }
  // What the app was last told of a thing, without asking the Engine.
  function stampOf(key: string) {
    const view = at.view(), [kind, a] = key.split(':'), on = ready(view), row = at.listed?.()?.find(p => p.page === a), r = kind === 'role' ? at.crew()?.roles.find(r => r.name === a) : undefined
    return JSON.stringify([view?.state, on && [on.voyage.slug, on.voyage.recorded, waitingRows(on).length], view?.voyages?.map(v => [v.slug, v.title, v.recorded, v.status]),
      kind === 'page' || kind === 'block' ? row && [row.revision, row.number, row.archived] : at.listed?.()?.map(p => [p.page, p.title, p.place]), r && [r.title, r.status, r.busy, r.since, r.assignment], notesOn(key).map(n => [n.id, n.resolved])])
  }
  // `fresh` asks the Engine again for what it gave before, as when he opens the panel anew.
  async function read(key: string, fresh: boolean, many: number): Promise<Read> {
    const [kind, a, b] = key.split(':'), view = at.view(), here = ready(view)?.voyage.slug
    if (key === ENGINE) {
      const got = await port.engine() as Health, up = got.state === 'ok'
      return { state: 'ok', ...(up ? {} : { again: true }), about: { says: 'Engine', name: 'The Engine', icon: 'engine', label: 'The Engine', is: [up ? 'It keeps the records of everything in this Ship, and is connected.' : got.state === 'none' ? trouble.none : trouble[got.state]], from: [], parts: [],
        ...(up ? {} : { state: { words: got.state === 'none' ? 'No Engine' : 'Not answering', icon: 'refused' as const, tone: 'failure' as const } }), facts: up ? [['Version', [got.status.version]], ['Storage format', [got.status.schema === undefined ? 'Not recorded' : String(got.status.schema)]]] : [], before: [], after: [], changes: [], raw: [] } }
    }
    const slugs = ['voyage', 'step', 'decision', 'handback'].includes(kind) ? [a] : kind === 'role' && here ? [here] : []
    const heard = at.listed?.(), listed = heard ? undefined : await at.pages?.().catch(() => undefined), pages = heard ?? (listed?.state === 'ok' ? listed.pages : undefined)
    const found = kind === 'page' || kind === 'block' ? await pageKnown(a, fresh, many) : []
    if (found === 'draft') return { state: 'none', why: 'This Page is a draft on this Mac. The Engine has no saved version of it yet.', again: true }
    if (found === 'gone') return { state: 'none', why: 'The Engine has no saved version of this Page.', again: true }
    if (typeof found === 'string') return { state: 'none', why: trouble[found], again: true }
    const records = new Map<string, readonly Entry[]>(), steps = new Map<string, Standing>(), cut = new Set<string>()
    let short = '', note = '', again = !pages && !!at.pages, missed = false
    for (const slug of slugs) {
      const mark = markOf(slug), had = told.get(slug)
      if (!had || fresh || had.mark !== mark) {
        const got = await port.records(slug)
        if (got.state === 'ok') {
          const out = new Set(got.outside)
          told.set(slug, { mark, at: new Date().toISOString(), entries: got.entries.map(e => ({ ...e, ...(out.has(e.id) ? { outside: true as const } : {}), ...(got.covers?.[e.id] ? { covers: got.covers[e.id] } : {}) })), ...(got.steps ? { steps: got.steps } : {}), ...(got.partial ? { cut: true as const } : {}) })
        } else {
          again = true
          if (had) {
            // Asked for again until it is given, and until then it says from when it is.
            had.mark = ''
            const then = when(had.at)
            note = `${got.state === 'unreachable' ? 'The Engine isn’t answering' : 'The Engine’s records couldn’t be read'}. This is from ${then.includes(',') ? '' : 'today at '}${then}.`
          } else if (kind !== 'role') return { state: 'none', why: trouble[got.state], again: true }
          else missed = true
        }
      }
      const now = told.get(slug)
      if (!now) continue
      records.set(slug, now.entries)
      if (now.steps) steps.set(slug, now.steps)
      if (now.cut) { cut.add(slug); short = `Only the first ${now.entries.length.toLocaleString('en-US')} records were read.`; note = `${note} ${short} How anything stands now isn’t known.`.trim() }
    }
    // Every listed Voyage is looked at for a Page, by the look Search and the Page itself share.
    const naming = kind === 'page' ? await at.naming?.(a).catch(() => undefined) : undefined, onScreen = ready(view)
    const spoken = kind === 'message' ? at.message?.(a, b) : undefined, message = spoken && await port.clean(spoken).catch(() => null)
    if (spoken && !message) return { state: 'none', why: 'This message couldn’t be read.', again: true }
    const known: Known = { records, steps, cut, versions: found, pages: pages ?? [], ship: at.ship?.() || undefined, ...(pages ? {} : { unlisted: true as const }), ...(missed ? { missed: true as const } : {}), ...(found.length && found[0].version.revision !== 1 ? { unborn: true as const } : {}), ...(naming ? { naming } : {}), ...(onScreen ? { waiting: { slug: onScreen.voyage.slug, count: waitingRows(onScreen).length } } : {}), ...(message ? { message } : {}), ...(kind === 'message' || kind === 'block' ? { notes: notesOn(key).map(n => ({ words: n.words, at: n.at, quote: n.quote, ...(n.resolved ? { resolved: true as const } : {}) })) } : {}), voyages: (view?.voyages ?? []).map(v => ({ slug: v.slug, title: v.title, scope: v.scope, missionTitle: v.missionTitle, missionGoal: v.missionGoal })) }
    const about = aboutOf(key, known)
    if (!about) return { state: 'none', why: takenOut(key, found, known.ship) ?? 'Nothing is recorded about this.' }
    if (short) about.short = short
    if (note) about.note = note
    if (kind === 'role') crewKnown(a, about, here && records.get(here)?.length ? { key: 'voyage:' + here, name: ready(view)!.voyage.title } : undefined)
    return { state: 'ok', about, ...(again ? { again: true } : {}) }
  }
  // What the app itself knows of a crew member now, beside what the journal has.
  function crewKnown(id: string, about: About, voyage?: { key: string; name: string }) {
    const r = at.crew()?.roles.find(r => r.name === id), held = r?.assignment
    if (r) about.name = r.title
    if (r?.status === 'waiting') { const { words, icon } = crewGlyph('waiting'); about.state = { words, icon, tone: 'attention' } }
    else if (r?.busy) about.state = { words: 'Working', icon: 'running', tone: 'execution' }
    if (voyage) about.is = ['A member of your crew. What is shown here is from ', voyage, '.']
    about.facts = [...(held && typeof held === 'object' ? [['Runs on', [held.harness]] as [string, Words[]]] : []), ...(r?.since ? [['Here since', [when(r.since)]] as [string, Words[]]] : []), ...about.facts]
  }

  function open(first: Thing, back?: HTMLElement) {
    if (show) return show(keyOf(first))
    // Opened from the sidebar, it stays by the sidebar's own row for a thing.
    let nav = !!(back ?? document.activeElement)?.closest('nav')
    let key = keyOf(first), name = first.name, trail: { key: string; name: string }[] = [], keep = false, picking = false, raw = false, every = false, rest = false, nowhere = false
    let seenAt: string | undefined, many = VERSIONS, fresh = true
    let got: Read | undefined, drawn = '', turn = 0, busy = false, again = 0, tick: (() => Promise<void>) | undefined
    // What was scrolled to make room, and where it was.
    let moved: { el: Element; from: number; to: number } | undefined
    const box = node('aside', '', 'deck'), tie = node('div', '', 'deckTie'), aim = node('div', '', 'deckAim'), aimed = node('span')
    box.setAttribute('role', 'dialog')
    tie.setAttribute('aria-hidden', 'true')
    aim.setAttribute('aria-hidden', 'true')
    aim.hidden = true
    aim.append(aimed)

    const glyph = (which: Icon) => { const s = node('span', '', 'deckFace'); s.innerHTML = icon(which); return s }
    const portrait = (id: string) => { const s = node('span', '', 'deckFace'); s.innerHTML = roleIcon(id); return s }
    const act = (what: string, words: string, which: Icon | undefined, run: () => void) => {
      const b = press('', run)
      b.dataset.deckAct = what
      if (which) b.innerHTML = icon(which)
      if (words) b.append(node('span', words))
      return b
    }
    const words = (all: Words[]) => all.map(w => {
      if (typeof w === 'string') return w
      const b = leadsTo(press(w.name, () => go(w.key, w.name)), voyageIn(w.key))
      b.dataset.deckGo = w.key
      return b
    })
    const para = (all: Words[], mark = '') => { const p = node('p', '', mark); p.append(...words(all)); return p }
    const part = (title: string, ...inside: (Node | string)[]) => { const s = node('section'); s.append(node('h3', title), ...inside); return s }
    const rows = (all: { words: string; icon: Icon }[]) => { const ul = node('ul', '', 'deckRows'); ul.append(...all.map(r => { const li = node('li'); li.innerHTML = icon(r.icon); li.dataset.icon = r.icon; li.append(node('span', r.words)); return li })); return ul }

    function head(a?: About) {
      const el = node('header'), who = node('div'), top = node('p'), title = node('h2', a?.name ?? name), does = node('div', '', 'deckDoes'), was = trail.at(-1)
      if (was) { const b = leadsTo(act('back', '', 'back', () => { trail.pop(); move(was.key, was.name) }), voyageIn(was.key)); b.setAttribute('aria-label', b.title = 'Back to ' + was.name); el.append(b) }
      top.append(node('span', 'Below Deck' + (a ? ' · ' + a.says : '')))
      if (a?.state) { const s = node('span', '', 'deckState'); s.dataset.tone = a.state.tone; s.innerHTML = icon(a.state.icon); s.append(a.state.words); top.append(s) }
      title.tabIndex = -1
      who.append(top, title)
      const pick = act('pick', 'Pick another', 'aim', () => choose(!picking)), stay = act('keep', keep ? 'Kept open' : 'Keep open', 'pin', () => { keep = !keep; draw() }), close = act('close', '', 'close', () => shut?.())
      pick.setAttribute('aria-pressed', String(picking))
      stay.setAttribute('aria-pressed', String(keep))
      stay.title = keep ? 'It stays open until you close it' : 'It closes when you press somewhere else'
      close.setAttribute('aria-label', 'Close Below Deck')
      close.title = 'Close (Esc)'
      does.append(pick, stay, close)
      el.append(a?.face ? portrait(a.face) : glyph(a?.icon ?? 'layers'), who, does)
      return el
    }
    function changeLine(c: Change) {
      const li = node('li'), inside = node('div'), line = node('p'), said = node('span'), diff = node('div', '', 'deckDiff')
      // A crew member's name opens what is known of them.
      const { role } = c, who = node('b')
      who.append(...words([role && key !== 'role:' + role ? { key: 'role:' + role, name: c.who } : c.who]))
      if (c.who) said.append(who, ' ' + c.what.replace(/^[A-Z](?![A-Z])/, x => x.toLowerCase()))
      else said.append(c.what)
      line.append(said, node('small', when(c.at) + (c.until && when(c.until) !== when(c.at) ? ' to ' + when(c.until) : '') + (c.later ? ' · replaced later' : '')))
      for (const d of c.diff) for (const [mark, text] of [['was', d.was], ['now', d.now]] as const) if (text) {
        const p = node('p')
        p.dataset.deckWords = mark
        p.append(Object.assign(node('span', mark === 'was' ? 'Before: ' : 'After: '), { className: 'visually-hidden' }), text)
        diff.append(p)
      }
      inside.append(line, ...(diff.childElementCount ? [diff] : []), ...(c.words ? [node('p', c.words, 'deckText')] : []), ...(c.more ? [node('small', c.more)] : []))
      li.append(c.role ? portrait(c.role) : glyph('person'), inside)
      return li
    }
    function side(title: string, all: Join[], unsure = '') {
      // Nothing records what came before a crew member, so that is not said of each one.
      if (!all.length) return node('p', unsure || (key.startsWith('role:') && title === 'Before it' ? '' : `Nothing recorded ${title.toLowerCase()}`), 'deckNone')
      const el = node('div'), ul = node('ul'), some = rest || all.length <= JOINS ? all : all.slice(0, JOINS - 1)
      for (const j of some) {
        const li = node('li'), b = leadsTo(press('', () => go(j.key, j.name)), voyageIn(j.key)), text = node('span'), why = node('small', j.why)
        b.dataset.deckGo = j.key
        if (j.waits) why.dataset.waits = ''
        text.append(node('b', j.name), why)
        b.append(j.face ? portrait(j.face) : glyph(j.icon), text)
        li.append(b)
        ul.append(li)
      }
      if (all.length > JOINS) {
        const li = node('li'), b = act('rest', rest ? 'Show fewer' : `${all.length - some.length} more`, undefined, () => { rest = !rest; draw() })
        b.setAttribute('aria-expanded', String(rest))
        li.append(b)
        ul.append(li)
      }
      el.append(node('h4', title), ul, ...(unsure ? [node('p', unsure, 'quiet')] : []))
      return el
    }
    function bodyOf(a: About) {
      const el = node('div', '', 'deckBody'), lead = node('div', '', 'deckLead'), left = node('section'), right = node('section')
      if (a.note) el.append(node('p', a.note, 'deckNote'))
      left.append(Object.assign(node('h3', 'What it is'), { className: 'visually-hidden' }), para(a.is, 'deckIs'))
      if (a.from.length) left.append(node('h3', 'Where it came from'), para(a.from))
      for (const [title, text] of a.parts) left.append(node('h3', title), node('p', text, 'deckText'))
      if (a.facts.length) { const dl = node('dl'); for (const [k, v] of a.facts) { const row = node('div'), dd = node('dd'); dd.append(...words(v)); row.append(node('dt', k), dd); dl.append(row) } right.append(dl) }
      if (a.list) right.append(node('h3', a.list.name), rows(a.list.rows))
      lead.append(left, ...(right.childElementCount ? [right] : []))
      el.append(lead)
      if (a.before.length + a.after.length || a.unsure) {
        const map = node('div', '', 'deckMap'), self = node('p', '', 'deckSelf')
        self.append(a.face ? portrait(a.face) : glyph(a.icon), node('span', a.label))
        map.append(side('Before it', a.before), self, side('After it', a.after, a.unsure), document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
        map.lastElementChild!.setAttribute('aria-hidden', 'true')
        const links = part('Connected to', map)
        links.dataset.deckLinks = ''
        el.append(links)
      }
      if (a.changes && key !== ENGINE) {
        const ol = node('ol', '', 'deckChanges'), some = every ? a.changes : a.changes.slice(0, CHANGES), s = part('What changed it', ...(a.changes.length ? [ol] : [node('p', 'Not recorded.')]))
        ol.append(...some.map(changeLine))
        if (a.changes.length > CHANGES) { const b = act('all', every ? `Show the latest ${CHANGES}` : 'Show all ' + a.changes.length, undefined, () => { every = !every; draw() }); b.setAttribute('aria-expanded', String(every)); s.append(b) }
        if (a.short) s.append(node('p', a.short, 'quiet'))
        if (a.older) s.append(act('older', 'Read earlier versions', undefined, () => { many += MORE; every = true; void load() }))
        el.append(s)
      }
      return el
    }
    // The records themselves. What a session or the Engine writes goes on by itself while it is open.
    const logs = node('div', '', 'deckLogs')
    function rawPart(a: About) {
      const s = part('Raw records'), [kind, id] = key.split(':')
      s.dataset.deckRaw = ''
      if (kind === 'role' || key === ENGINE) {
        s.append(logs)
        tick ??= key === ENGINE ? engineLog(logs, port, () => stampOf(ENGINE)) : sessionLog(logs, () => box.querySelector<HTMLElement>('[data-deck-body]')!, port, id, () => at.crew()?.roles ?? [])
      }
      if (a.raw.length) {
        const ul = node('ul')
        for (const r of a.raw) {
          const li = node('li'), fold = node('details'), top = node('summary')
          fold.dataset.record = r.id
          top.append(node('code', r.id), node('b', r.name), node('span', r.by), node('small', when(r.at)))
          fold.append(top)
          fold.addEventListener('toggle', () => { if (fold.open && fold.childElementCount === 1) fold.append(pre(JSON.stringify(r.body, null, 2), 'Record ' + r.id)) })
          li.append(fold)
          ul.append(li)
        }
        s.append(ul)
      }
      return s
    }
    function foot(a?: About) {
      const el = node('footer'), next = act('down', '', 'chevd', down)
      next.append(node('span'))
      el.append(next)
      if (a && (a.raw.length || tick || key === ENGINE || key.startsWith('role:'))) {
        const b = act('raw', raw ? 'Hide raw records' : 'Raw records', undefined, () => { raw = !raw; draw(); if (raw) { void beat(); box.querySelector('[data-deck-raw]')!.scrollIntoView({ block: 'start', behavior: calm() ? 'instant' : 'smooth' }) } })
        if (a.raw.length) b.append(node('small', String(a.raw.length)))
        b.setAttribute('aria-expanded', String(raw))
        el.append(b)
      }
      return el
    }
    // The foot names the next part that is out of sight. At the end it says nothing.
    function below() {
      const body = box.querySelector<HTMLElement>('[data-deck-body]'), b = box.querySelector<HTMLButtonElement>('[data-deck-act=down]')
      if (!body || !b) return
      const end = body.getBoundingClientRect().bottom, left = body.scrollHeight - body.clientHeight - body.scrollTop > 4
      const next = left ? [...body.querySelectorAll('h3:not(.visually-hidden)')].find(h => h.getBoundingClientRect().bottom > end - 24) : undefined
      box.toggleAttribute('data-more', left)
      b.disabled = !left
      b.lastElementChild!.textContent = next ? next.textContent : left ? 'More' : ''
      return next
    }
    function down() {
      const body = box.querySelector<HTMLElement>('[data-deck-body]')!, next = below()
      body.scrollBy({ top: next ? next.getBoundingClientRect().top - body.getBoundingClientRect().top - 16 : body.clientHeight * .8, behavior: calm() ? 'instant' : 'smooth' })
    }

    function draw(fresh = false) {
      const a = got?.state === 'ok' ? got.about : undefined, old = box.querySelector<HTMLElement>('[data-deck-body]'), top = fresh ? 0 : old?.scrollTop ?? 0
      const held = box.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined
      const mark = held?.dataset.deckAct ? `[data-deck-act="${held.dataset.deckAct}"]` : held?.dataset.deckGo ? `[data-deck-go="${CSS.escape(held.dataset.deckGo)}"]` : held?.closest<HTMLElement>('[data-record]') ? `[data-record="${CSS.escape(held.closest<HTMLElement>('[data-record]')!.dataset.record!)}"] > summary` : 'h2'
      const unfolded = [...box.querySelectorAll<HTMLElement>('[data-record]')].filter(x => (x as HTMLDetailsElement).open).map(x => x.dataset.record)
      const body = a ? bodyOf(a) : node('div', '', 'deckBody')
      if (!a) body.append(node('p', got ? got.state === 'none' ? got.why : '' : 'Reading what is recorded', 'deckIs'))
      else if (raw) body.append(rawPart(a))
      body.tabIndex = 0
      body.setAttribute('role', 'group')
      body.setAttribute('aria-label', 'About ' + (a?.name ?? name))
      box.setAttribute('aria-label', 'Below Deck: ' + (a?.name ?? name))
      const away = leadsTo(act('show', 'Show it', 'open', () => { void at.go(where(key)).then(() => settle()) }), voyageIn(key))
      away.hidden = true
      box.replaceChildren(head(a), away, body, foot(a))
      for (const d of body.querySelectorAll<HTMLDetailsElement>('[data-record]')) if (unfolded.includes(d.dataset.record)) d.open = true
      box.removeAttribute('data-more')
      place()
      body.scrollTop = top
      body.onscroll = below
      // A press outside may have the keys. They stay with him then.
      if (held && !logs.contains(held)) box.querySelector<HTMLElement>(mark)?.focus({ preventScroll: true })
    }

    // The part of the window it may use, under the top bar.
    const room = () => ({ left: EDGE, top: (root.querySelector('header')?.getBoundingClientRect().bottom ?? 0) + EDGE, right: innerWidth - EDGE, bottom: innerHeight - EDGE })
    // The part of the thing that is in view, or nothing.
    function seen(el = spot(key, nav)): { left: number; top: number; right: number; bottom: number } | undefined {
      if (!el) return
      const r = boxOf(el), b = { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, header = room().top - EDGE
      for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(x).overflowY)) {
        const c = x.getBoundingClientRect()
        b.top = Math.max(b.top, c.top); b.bottom = Math.min(b.bottom, c.bottom); b.left = Math.max(b.left, c.left); b.right = Math.min(b.right, c.right)
      }
      b.top = Math.max(b.top, header)
      b.bottom = Math.min(b.bottom, innerHeight)
      return b.bottom - b.top > 6 && b.right - b.left > 6 ? b : undefined
    }
    // In a narrow window it stands at the foot, under its thing, and no taller than what it says.
    function low(r = seen()) {
      box.style.height = 'auto'
      return Math.max(Math.min(box.offsetHeight, LEAST), Math.min(box.offsetHeight, innerHeight * (r ? .8 : .62), r ? innerHeight - r.bottom - 24 : Infinity)) + 'px'
    }
    // Beside its thing, else under or over it. As tall as what it says, up to the most there is room for.
    function place() {
      const a = room(), r = seen(), clear = { left: '', top: '', width: '', height: '' }
      Object.assign(box.style, clear)
      if (narrow()) { box.style.height = low(r); return lines() }
      const page = /^(page|block):/.test(key) && !!spot(key)?.closest('main'), w = Math.min(page ? OVER_PAGE : WIDE, a.right - a.left)
      Object.assign(box.style, { width: w + 'px', height: 'auto' })
      let h = Math.min(HIGH, box.offsetHeight, a.bottom - a.top), x = a.right - w, y = a.top
      if (r) {
        const mid = (r.top + Math.min(r.bottom, r.top + 200)) / 2, under = a.bottom - r.bottom, over = r.top - a.top
        y = Math.max(a.top, Math.min(mid - 150, a.bottom - h))
        if (a.right - r.right >= w + GAP) x = r.right + GAP
        else if (r.left - a.left >= w + GAP) x = r.left - GAP - w
        else if (Math.max(under, over) >= LOW + GAP) {
          const down = under >= LOW + GAP
          h = Math.min(h, (down ? under : over) - GAP)
          x = page ? a.right - w : Math.max(a.left, Math.min(r.left + 40, a.right - w))
          y = down ? r.bottom + GAP : r.top - GAP - h
        } else x = r.left + 150 > a.right - w && r.left - a.left > a.right - r.right ? a.left : a.right - w
      }
      Object.assign(box.style, { left: Math.max(a.left, x) + 'px', top: y + 'px', width: w + 'px', height: h + 'px' })
      lines()
    }
    // The ring and the neck follow the thing as he scrolls. The panel stays where it is.
    let tied = ''
    function lines() {
      const r = seen(), away = box.querySelector<HTMLElement>('[data-deck-act=show]')
      const shownIt = !r && key !== ENGINE && got?.state === 'ok' && !nowhere
      if (away && away.hidden === shownIt) {
        away.hidden = !shownIt
        // Its row comes and goes after the panel was measured, so the panel takes that much more or less.
        if (narrow()) box.style.height = low(r)
        else if (box.style.height) {
          const top = box.getBoundingClientRect().top
          box.style.height = 'auto'
          box.style.height = Math.min(HIGH, box.offsetHeight, room().bottom - top) + 'px'
        }
      }
      const p = box.getBoundingClientRect()
      let svg = ''
      if (r) {
        const o = 3, L = r.left - o, T = r.top - o, R = r.right + o, B = r.bottom + o
        // It is no taller than the ring, so it stays off the words above and below it.
        const flat = p.left >= R || p.right <= L, from = p.left >= R ? R : p.right <= L ? L : p.top >= B ? B : T, to = p.left >= R ? p.left : p.right <= L ? p.right : p.top >= B ? p.top : p.bottom
        const apart = flat || p.top >= B || p.bottom <= T, [lo, hi, plo, phi] = flat ? [T, B, p.top, p.bottom] : [L, R, p.left, p.right]
        const half = Math.max(2, Math.min((hi - lo) / 2 - 8, 44)), wide = half + 16, near = (n: number, a: number, b: number) => Math.max(a, Math.min(n, b))
        const there = near((lo + hi) / 2, plo + wide + 16, phi - wide - 16), here = near(there, lo + 8 + half, hi - 8 - half), mid = (from + to) / 2
        const point = (along: number, across: number) => flat ? `${along} ${across}` : `${across} ${along}`
        svg = (apart ? `<path d="M${point(from, here - half)}C${point(mid, here - half)} ${point(mid, there - wide)} ${point(to, there - wide)}L${point(to, there + wide)}C${point(mid, there + wide)} ${point(mid, here + half)} ${point(from, here + half)}Z"/>` : '')
          + `<rect x="${L}" y="${T}" width="${R - L}" height="${B - T}" rx="8"/>`
      }
      if (svg !== tied) { tied = svg; tie.innerHTML = svg && `<svg>${svg}</svg>` }
      const map = box.querySelector<HTMLElement>('[data-deck-map]'), curves = map?.querySelector(':scope > svg')
      if (map && curves) {
        const m = map.getBoundingClientRect(), s = map.querySelector('[data-deck-self]')!.getBoundingClientRect(), sy = s.top - m.top + s.height / 2, sl = s.left - m.left, sr = s.right - m.left
        curves.innerHTML = narrow() ? '' : [...map.querySelectorAll('li button')].map(b => { const c = b.getBoundingClientRect(), y = c.top - m.top + c.height / 2, l = c.left - m.left, e = c.right - m.left; return e < sl ? `<path d="M${e} ${y}C${e + 18} ${y} ${sl - 18} ${sy} ${sl} ${sy}"/>` : `<path d="M${sr} ${sy}C${sr + 18} ${sy} ${l - 18} ${y} ${l} ${y}"/>` }).join('')
      }
      below()
    }
    const where = (key: string) => key.startsWith('block:') ? 'page:' + key.split(':')[1] : key.startsWith('message:') ? 'role:' + key.split(':')[1] : key
    // Brings the thing into view, and to the top of what it scrolls in when there is no room beside, under or over it.
    function settle(then?: () => void) {
      const el = spot(key, nav)
      if (el) {
        const a = room(), r = seen(el), w = Math.min(WIDE, a.right - a.left), tall = el.getBoundingClientRect().height
        let long = el.parentElement
        while (long && !(long.scrollHeight > long.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(long).overflowY))) long = long.parentElement
        const lift = (block: ScrollLogicalPosition) => { if (!long) return; const from = long.scrollTop; el.scrollIntoView({ block, behavior: 'instant' }); if (long.scrollTop !== from) moved = { el: long, from: moved?.el === long ? moved.from : from, to: long.scrollTop } }
        if (!r || narrow()) lift(narrow() ? 'start' : 'center')
        else if (Math.max(a.right - r.right, r.left - a.left) < w + GAP && Math.max(a.bottom - r.bottom, r.top - a.top) < Math.min(620, HIGH) && tall < innerHeight / 2) lift('start')
      }
      place()
      then?.()
    }
    async function load() {
      const mine = ++turn, of = key, anew = fresh
      seenAt = stampOf(of)
      let next: Read
      try { next = await read(of, anew, many).finally(released) } catch { next = { state: 'none', why: 'This couldn’t be read. It’s tried again.', again: true } }
      if (mine !== turn || !box.isConnected) return
      ;[again, fresh] = [Date.now(), false]
      const text = JSON.stringify(next)
      if (text === drawn) return
      const first = !drawn
      drawn = text
      got = next
      if (next.state === 'ok') name = next.about.name
      draw(first)
      if (first) settle()
    }
    function move(to: string, called: string) {
      key = to
      name = called
      got = undefined
      many = VERSIONS
      drawn = ''
      tick = undefined
      logs.replaceChildren()
      raw = every = rest = nowhere = false
      choose(false)
      draw(true)
      box.querySelector<HTMLElement>('h2')!.focus({ preventScroll: true })
      if (key !== ENGINE && !spot(key, nav)) void at.go(where(key)).then(async () => {
        // The app may draw it a moment later, and give its title the keys.
        for (let n = 0; n < 20 && key === to && !spot(key); n++) await new Promise(r => setTimeout(r, 75))
        if (key !== to || !box.isConnected) return
        // No screen shows it, so there is nothing to go to.
        nowhere = !spot(key)
        settle(() => box.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true }))
      })
      return load()
    }
    function go(to: string, called: string) {
      if (to === key) return
      trail.push({ key, name })
      void move(to, called)
    }

    // Pick another: what he points at is marked by name, and a press moves the panel there.
    let pointed: { key: string; name: string; nav: boolean } | undefined
    function choose(on: boolean) {
      picking = on
      root.toggleAttribute('data-deck-picking', on)
      aim.hidden = true
      pointed = undefined
      box.querySelector('[data-deck-act=pick]')?.setAttribute('aria-pressed', String(on))
    }
    function point(hit: EventTarget | null) {
      pointed = undefined
      aim.hidden = true
      if (!(hit instanceof Element) || !root.contains(hit) || box.contains(hit)) return
      const thing = thingAt(hit, root, at.view(), at.step()), to = keyOf(thing), el = to !== key && to !== ENGINE ? spot(to, !!hit.closest('nav')) : undefined, r = el && seen(el)
      if (!r) return
      pointed = { key: to, name: to.startsWith('block:') && thing.quote ? thing.quote : to.startsWith('message:') ? 'Message' : thing.name, nav: !!hit.closest('nav') }
      aim.hidden = false
      aimed.textContent = pointed.name
      Object.assign(aim.style, { left: r.left - 3 + 'px', top: r.top - 3 + 'px', width: r.right - r.left + 6 + 'px', height: r.bottom - r.top + 6 + 'px' })
    }
    const off = new AbortController(), on = { capture: true, signal: off.signal }, mine = (e: Event) => e.target instanceof Element && (box.contains(e.target) || !!e.target.closest('[data-module-menu]'))
    window.addEventListener('pointermove', e => { if (picking) point(e.target) }, on)
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const) window.addEventListener(type, e => {
      if (!e.isTrusted || mine(e)) return
      if (picking) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (type !== 'click') return
        point(e.target)
        if (pointed) { nav = pointed.nav; go(pointed.key, pointed.name) }
      } else if (type === 'pointerdown' && !keep && !document.documentElement.dataset.noting) shut?.(false)
    }, on)
    window.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented || (!picking && !box.contains(document.activeElement))) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (picking) choose(false); else shut?.()
    }, on)
    window.addEventListener('scroll', e => { if (!box.contains(e.target as Node)) lines() }, on)
    window.addEventListener('resize', place, on)

    async function beat() {
      if (busy || document.hidden) return
      busy = true
      try {
        if (raw && tick) await tick()
        // Each read leaves a receipt in the Engine, so it is asked again only when something changed or it didn't answer.
        if (stampOf(key) !== seenAt || (got?.again && Date.now() - again > RETRY)) await load()
      } catch { /* asked again on the next beat */ }
      busy = false
      if (box.isConnected) lines()
    }
    const timer = setInterval(() => void beat(), 1000)
    show = to => { if (to === key) return box.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true }); trail.push({ key, name }); void move(to, '') }
    shut = (focus = true) => {
      clearInterval(timer)
      off.abort()
      turn++
      choose(false)
      const held = box.contains(document.activeElement)
      if (moved?.el.isConnected && Math.abs(moved.el.scrollTop - moved.to) < 2) moved.el.scrollTop = moved.from
      box.remove()
      tie.remove()
      aim.remove()
      shut = show = undefined
      at.turned?.(false)
      if (focus && held && back?.isConnected) back.focus({ preventScroll: true })
    }
    root.append(tie, box, aim)
    at.turned?.(true)
    draw(true)
    box.querySelector<HTMLElement>('h2')!.focus({ preventScroll: true })
    void load().then(() => {
      if (!box.isConnected || calm()) return
      box.animate([{ opacity: 0, transform: narrow() ? 'translateY(24px)' : 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,0,0,1)' })
      tie.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240 })
    })
  }
  return { open, toggle: (thing: Thing, back?: HTMLElement) => shut ? shut() : open(thing, back) }
}
