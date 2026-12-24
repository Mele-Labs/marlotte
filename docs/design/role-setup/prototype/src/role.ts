// The role page: a crew member's character beside the Page that is their brief, with what they run on, what
// they may do and what makes them step in. The Page is the app's own and saves as any Page does.
import { ACTS, areaWords, alike, backdrop, board, covered, dressed, e, face, faces, files, icon, list, mayWords, MODES, optionName, optionsFor, portrait, rolled, THEIRS, traitName, wouldRun, WORLDS, whatWords, whenWords,
  type Ask, type Done, type Look, type Mode, type Role, type Traits, type Trigger, type When } from '../components/role-model'
import { choose, panel } from './role-pop'
import { put } from './role-put'

type World = 'nautical' | 'space' | 'forest'
type Back = { label: string; run(): void }
type Port = {
  all(): Role[]; asks(): Ask[]; week: Done[]; plan: Record<string, string>; project: string[]; world(): World; models: [string, string][]
  starts: { id: string; name: string; what: string }[]
  change(name: string, change: Partial<Role>): void; create(): Role; begin(name: string, start: string): void; drop(name: string): void
  settle(asks: string[], how: 'again' | 'without' | 'undo'): void; changed(fn: () => void): void; pull: { n: number; title: string; waits: [string, string, string][] }
}
const port = () => (window as Window & { offlineVoyage?: { roles?: Port } }).offlineVoyage!.roles!
const root = () => document.querySelector<HTMLElement>('main-host')!
const named = (name: string) => port().all().find(r => r.name === name)
const theme = () => document.documentElement.dataset.theme === 'fieldnotes' ? 'fieldnotes' as const : 'midnight' as const
const clock = (at: number) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
const day = (at: number) => new Date(at).toLocaleDateString('en-US', { weekday: 'short' })
const talk = (name: string) => root().querySelector<HTMLElement>(`[data-crew-rail="${CSS.escape(name)}"]`)?.click()

export const rolePage = { open: (_page: string, _from?: Back): void => {}, voyage: (_slug: string): void => {}, draw }
function openRole(name: string) {
  const r = named(name)
  if (r) show(r), rolePage.open(r.page, { label: r.fresh ? 'Crew' : r.title, run: () => talk(r.fresh ? 'first-mate' : name) })
}

// ---- Portraits ----
const worldOf = (l: Look) => l.world || port().world()
const worn = (l: Look) => dressed(l.t, port().world(), worldOf(l))
function show(r: Role) {
  if (r.look) faces.set(r.name, portrait(worn(r.look)))
  else faces.delete(r.name)
  const src = faces.get(r.name)
  if (src) root().querySelectorAll<HTMLImageElement>(`[data-crew-rail="${CSS.escape(r.name)}"] img, img[data-of="${CSS.escape(r.name)}"]`).forEach(x => { x.src = src })
}
const behind = new Map<string, string>()
const scenery = (world: World) => { const k = world + theme(); if (!behind.has(k)) behind.set(k, backdrop(world, theme())); return behind.get(k)! }

let away = () => {}, looking = ''
function draw(box: HTMLElement, page: string | null, title: HTMLTextAreaElement, text: HTMLElement) {
  away()
  const start = page && port().all().find(r => r.page === page)
  if (!start) {
    const at = root().querySelector<HTMLElement>('header .current'), above = root().querySelector<HTMLElement>('[data-crew-crumb]')
    if (at && above && !above.hidden) { at.textContent = 'Pages'; above.hidden = true }
    root().querySelectorAll('[data-crew-rail][aria-current], [data-role-new][aria-current]').forEach(x => x.removeAttribute('aria-current'))
    return
  }
  const name = start.name, me = () => named(name)!
  box.dataset.role = name
  title.placeholder = 'Name this crew member'
  const side = document.createElement('aside'), facts = document.createElement('dl'), steps = document.createElement('section'), starts = document.createElement('div')
  side.dataset.roleLook = facts.dataset.roleFacts = steps.dataset.roleSteps = starts.dataset.roleStarts = ''
  side.setAttribute('aria-label', 'Look')
  steps.setAttribute('aria-label', 'Triggers')
  box.prepend(side)
  title.after(facts, starts)
  text.after(steps)
  const crumb = root().querySelector<HTMLElement>('header .current')
  // The app marks this as one of the Pages. It is the crew member's, so their row is the current one.
  const place = () => {
    const words = title.value.trim() || 'New crew member', above = root().querySelector<HTMLElement>('[data-crew-crumb]'), row = root().querySelector(`[data-crew-rail="${CSS.escape(name)}"]`) ?? root().querySelector('[data-role-new]')
    if (crumb && crumb.textContent !== words) crumb.textContent = words
    if (above?.hidden) above.hidden = false
    root().querySelectorAll('[role=tree] [aria-current]').forEach(x => { if (x !== row) x.removeAttribute('aria-current') })
    if (row && !row.hasAttribute('aria-current')) row.setAttribute('aria-current', 'page')
  }

  // ---- The character ----
  let past: (Look | null)[] = [], future: (Look | null)[] = [], open = '', rowsOut = innerWidth > 1080 && (start.fresh || looking === name)
  if (rowsOut) looking = name
  const look = (next: Look | null, keep = true) => {
    if (keep) { past.push(me().look); future = [] }
    port().change(name, { look: next })
    show(me())
    drawLook()
  }
  const turn = (k: string, by: number) => {
    const l = me().look!
    if (k === 'world') { const all = ['', ...WORLDS.map(w => w[0]).filter(w => w !== port().world())], to = all[(all.indexOf(l.world) + by + all.length) % all.length]; return look({ ...l, world: to as World }) }
    const all = optionsFor(k, port().world())
    look({ ...l, t: { ...l.t, [k]: all[(all.indexOf(l.t[k]) + by + all.length) % all.length] } })
  }
  function drawLook() {
    const held = side.contains(document.activeElement) ? document.activeElement as HTMLElement : null
    const r = me(), l = r.look, world = l ? worldOf(l) : port().world()
    const twin = l && port().all().find(o => o.name !== name && o.look && alike(o.look.t, l.t))
    const act = (does: string, words: string, off = false) => `<button type="button" data-does="${does}"${off ? ' disabled' : ''}>${words}</button>`
    const rows = !l || !rowsOut ? '' : open
      ? `<div data-role-options role="group" aria-label="${traitName(open, world)}"><button type="button" data-does="shut">${icon('back')}<span>${traitName(open, world)}</span></button><div>${optionsFor(open, port().world()).map(o => {
        const t = dressed({ ...l.t, [open]: o }, port().world(), world)
        return `<button type="button" data-does="pick" data-trait="${o}" aria-pressed="${l.t[open] === o}"><img alt="" src="${portrait(t)}"><span>${e(optionName(open, t[open]))}</span></button>` }).join('')}</div></div>`
      : `<ul>${['world', ...THEIRS].map(k => { const n = k === 'world' ? 'World' : traitName(k, world), v = k === 'world' ? l.world ? WORLDS.find(w => w[0] === l.world)![1] : 'The Ship’s' : optionName(k, worn(l)[k])
        return `<li data-trait="${k}"><button type="button" data-does="back" data-trait="${k}" aria-label="Previous ${n.toLowerCase()}">${icon('back')}</button><button type="button" data-does="${k === 'world' ? 'on' : 'open'}" data-trait="${k}"><span>${n}</span><b>${e(v)}</b></button><button type="button" data-does="on" data-trait="${k}" aria-label="Next ${n.toLowerCase()}">${icon('chev')}</button></li>` }).join('')}</ul>`
    put(side, `<div data-role-stage><img data-part="scene" alt="" src="${scenery(world)}"><img data-part="face" alt="${e(r.title || 'New crew member')}" src="${faces.get(name) ?? (l ? portrait(worn(l)) : undefined) ?? (face(name, r.title, 'sheet').match(/src="([^"]+)"/)?.[1] ?? '')}"></div>
      <div data-role-rows><div data-role-acts>${l ? act('reroll', 'Reroll') + `<button type="button" data-does="rows" aria-expanded="${rowsOut}">Change the look</button>` : act('own', 'Give them a new look')}${past.length || future.length ? act('undo', 'Undo', !past.length) + act('redo', 'Redo', !future.length) : ''}</div>
      ${twin ? `<p role="status">Close to ${e(twin.title)} when small.</p>` : ''}${rows}</div>`)
    // Undo that has run out can't hold the focus it had.
    if (held && (!held.isConnected || (held as HTMLButtonElement).disabled)) side.querySelector<HTMLElement>('[data-does=reroll], [data-does=own]')?.focus({ preventScroll: true })
  }
  side.onclick = ev => {
    const b = (ev.target as Element).closest<HTMLElement>('[data-does]'), l = me().look
    if (!b) return
    const does = b.dataset.does, k = b.dataset.trait ?? ''
    if (does === 'rows') { rowsOut = !rowsOut; looking = rowsOut ? name : ''; open = ''; drawLook() }
    else if (does === 'on') turn(k, 1)
    else if (does === 'back') turn(k, -1)
    else if (does === 'open') { open = k; drawLook(); side.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true }) }
    else if (does === 'shut') { const was = open; open = ''; drawLook(); side.querySelector<HTMLElement>(`[data-does=open][data-trait=${was}]`)?.focus({ preventScroll: true }) }
    else if (does === 'pick') look({ ...l!, t: { ...l!.t, [open]: k } })
    else if (does === 'undo') { future.push(me().look); look(past.pop()!, false) }
    else if (does === 'redo') { past.push(me().look); look(future.pop()!, false) }
    else { let t: Traits; do t = rolled(crypto.randomUUID(), port().world()); while (port().all().some(o => o.name !== name && o.look && alike(o.look.t, t))); look({ world: l?.world ?? '', t }) }
  }

  // ---- What they run on, and may do ----
  function drawFacts() {
    const r = me(), of = port().models.find(m => m[0] === r.model)!
    put(facts, `<div><dt>Runs on</dt><dd><button type="button" data-does="model">${e(of[0])}</button></dd></div><div><dt>May</dt><dd><button type="button" data-does="may">${e(mayWords(r.may))}</button></dd></div>`)
  }
  facts.onclick = ev => {
    const b = (ev.target as Element).closest<HTMLElement>('[data-does]')
    if (b?.dataset.does === 'model') choose(b, 'Runs on', port().models.map(([m, what]) => ({ name: m, what, on: m === me().model, run: () => { port().change(name, { model: m }); drawFacts() } })))
    if (b?.dataset.does === 'may') {
      const html = () => ACTS.map(([k, words]) => `<div role="radiogroup" aria-label="${words}"><span>${words}</span>${MODES.map(([m, w]) => `<button type="button" role="radio" data-n="${k} ${m}" aria-checked="${me().may[k] === m}">${w}</button>`).join('')}</div>`).join('') + '<p>On this Mac it can do whatever your own Claude Code can.</p>'
      const p = panel(b, 'What it may do', `<div data-role-may>${html()}</div>`), into = p.box.querySelector<HTMLElement>('[data-role-may]')!
      p.box.querySelector<HTMLElement>('[aria-checked=true]')?.focus()
      into.onclick = click => { const [k, m] = (click.target as Element).closest<HTMLElement>('[data-n]')?.dataset.n?.split(' ') ?? []; if (k) { port().change(name, { may: { ...me().may, [k]: m as Mode } }); put(into, html()); drawFacts() } }
    }
  }

  // ---- A new one can start from words that work ----
  const drawStarts = () => { const on = me().fresh && !text.textContent!.trim(); put(starts, on ? `<p>Write what they should look for, or start from one of these.</p><div>${port().starts.map(s => `<button type="button" data-does="${s.id}"><b>${e(s.name)}</b><span>${e(s.what)}</span></button>`).join('')}</div>` : '') }
  starts.onclick = ev => { const b = (ev.target as Element).closest<HTMLElement>('[data-does]'); if (b) { port().change(name, { title: title.value.trim() }); port().begin(name, b.dataset.does!); openRole(name) } }

  // ---- What makes them step in ----
  const shown = new Set<string>()
  let gone: { t: Trigger; at: number; altered?: boolean } | undefined
  const put1 = (id: string, does: string) => steps.querySelector<HTMLElement>(`[data-trigger="${id}"] [data-does=${does}]`)?.focus({ preventScroll: true })
  const change = (id: string, c: Partial<Trigger>, edited = true) => { port().change(name, { altered: me().altered || !!me().triggers.find(t => t.id === id)!.on, triggers: me().triggers.map(t => t.id === id ? { ...t, ...edited ? { changed: true } : {}, ...c } : t) }); drawSteps() }
  function week(t: Trigger, of: Done[], hit: Done[]) {
    const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d.toDateString() })
    return `<i data-role-week aria-hidden="true">${days.map(d => { const all = of.filter(x => new Date(x.at).toDateString() === d).reverse(); return `<i><i>${all.map(x => `<i${hit.includes(x) ? ' data-hit' : ''}></i>`).join('')}</i><em>${new Date(d).toLocaleDateString('en-US', { weekday: 'narrow' })}</em></i>` }).join('')}</i>`
  }
  function drawSteps() {
    const r = me(), who = r.title || 'This one', runs = r.triggers.map(t => wouldRun(t, port().week, r.past?.minutes[1])), on = r.triggers.map((t, i) => t.on ? runs[i].hit : []).flat(), reviews = new Set(on).size
    // Only what was on all week, as it is now, really ran.
    const ran = !r.altered && r.triggers.every(t => !t.on || !t.changed)
    // A button never breaks across lines, and these are words of a sentence.
    const token = (does: string, words: string) => `<span role="button" tabindex="0" aria-haspopup="dialog" data-does="${does}">${e(words)}</span>⁠`
    put(steps, '<h2>Triggers</h2>' + r.triggers.map((t, i) => {
      const { of, hit } = runs[i], thing = t.when === 'step' ? 'finished steps' : t.when === 'opens' ? 'pull requests' : 'pull requests and pushes', real = t.on && !t.changed
      return `<article data-trigger="${t.id}"${t.on ? '' : ' data-off'}><p>When ${token('when', whenWords[t.when])} and it changed ${token('files', areaWords(t.areas))}, ${token('what', whatWords(t.when, t.holds))}.</p>
        <div><button type="button" data-does="runs" aria-expanded="${shown.has(t.id)}"${hit.length ? '' : ' disabled'}>${week(t, of, hit)}<span>${hit.length ? `${real ? 'Ran' : 'Would have run'} ${hit.length === 1 ? 'once' : hit.length + ' times'} last week` : 'Nothing last week would have set it off'}<small>${hit.length} of ${of.length} ${thing}</small></span>${hit.length ? icon('chevd') : ''}</button>
        ${t.on ? `<button type="button" data-does="on" aria-haspopup="menu">On${icon('chevd')}</button>` : `<button type="button" class="primary" data-does="turn">Turn on</button>`}<button type="button" data-does="more" aria-label="More for this trigger" aria-haspopup="menu">${icon('more')}</button></div>
        ${shown.has(t.id) ? `<ol>${hit.map((d, n) => `<li data-n="${n}"><time>${day(d.at)} ${clock(d.at)}</time><span>${d.pull ? `#${d.pull} ` : ''}${e(d.title)}<small>${e(d.where)}${d.by === name ? ` · ${e(who)}’s own work, so someone else ${real ? 'read' : 'would read'} it` : ''}</small></span><span>${files(covered(t.areas, d.files).length)}</span></li>`).join('')}</ol>` : ''}</article>`
    }).join('') + (gone ? `<p data-role-gone role="status">Removed. <button type="button" data-does="restore">Undo</button></p>` : '')
      + `<button type="button" data-does="add">${icon('plus')}<span>Add a trigger</span></button>`
      + (r.triggers.some(t => t.on) || r.past ? `<p data-role-cost>${!reviews ? '' : ran ? `${reviews} ${reviews === 1 ? 'review' : 'reviews'} last week. ` : `Would come to about ${reviews} ${reviews === 1 ? 'review' : 'reviews'} a week. `}${r.past ? `${e(who)}’s last ${r.past.n} reviews took ${r.past.minutes.join(' to ')} minutes and ${r.past.tokens.join(',000 to ')},000 tokens each, on your Claude account.` : 'No reviews yet, so there is no time or cost to show. They use your Claude account.'}</p>` : ''))
  }
  steps.onkeydown = ev => { const b = (ev.target as Element).closest<HTMLElement>('span[role=button]'); if (b && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); b.click() } }
  steps.onclick = ev => {
    const b = (ev.target as Element).closest<HTMLElement>('[data-does]')
    if (!b) return
    const id = b.closest<HTMLElement>('[data-trigger]')?.dataset.trigger ?? '', t = me().triggers.find(x => x.id === id)!, does = b.dataset.does
    if (does === 'add') { const id = 'tr_' + crypto.randomUUID().slice(0, 6); port().change(name, { triggers: [...me().triggers, { id, on: false, when: 'step', areas: [], holds: true }] }); gone = undefined; drawSteps(); steps.querySelector(`[data-trigger=${id}]`)!.scrollIntoView({ block: 'nearest' }); steps.querySelector<HTMLElement>(`[data-trigger=${id}] [data-does=when]`)!.focus({ preventScroll: true }) }
    else if (does === 'restore' && gone) { const all = [...me().triggers], had = all.map(x => x.id); all.splice(gone.at, 0, gone.t); port().change(name, { triggers: all, altered: gone.altered }); gone = undefined; drawSteps(); put1(all.find(x => !had.includes(x.id))!.id, 'more') }
    else if (does === 'when') choose(b, 'When', (['step', 'opens', 'pull'] as When[]).map(w => ({ name: whenWords[w][0].toUpperCase() + whenWords[w].slice(1), on: t.when === w, run: () => change(id, { when: w }) })))
    else if (does === 'what') choose(b, 'What then', [true, false].map(h => { const w = whatWords(t.when, h); return { name: w[0].toUpperCase() + w.slice(1), on: t.holds === h, run: () => change(id, { holds: h }) } }))
    else if (does === 'files') pickFiles(b, () => me().triggers.find(x => x.id === id)!.areas, areas => change(id, { areas }))
    else if (does === 'runs') { shown.has(id) ? shown.delete(id) : shown.add(id); drawSteps() }
    else if (does === 'turn') { change(id, { on: true, since: Date.now() }); put1(id, 'on') }
    else if (does === 'on') choose(b, 'This trigger', [{ name: 'Turn off', run: () => { change(id, { on: false }, false); put1(id, 'turn') } }])
    else if (does === 'more') choose(b, 'This trigger', [{ name: t.on ? 'Turn off' : 'Turn on', run: () => { change(id, { on: !t.on }, !t.on); put1(id, t.on ? 'turn' : 'on') } },
      { name: 'Remove', run: () => { gone = { t, at: me().triggers.indexOf(t), altered: me().altered }; port().change(name, { altered: me().altered || t.on, triggers: me().triggers.filter(x => x.id !== id) }); drawSteps(); steps.querySelector<HTMLElement>('[data-does=restore]')?.focus() } }])
  }

  const typed = () => { port().change(name, { title: title.value.trim() }); place(); drawSteps() }
  title.addEventListener('input', typed)
  const seen = new MutationObserver(drawStarts), painted = new MutationObserver(drawLook)
  seen.observe(text, { childList: true, subtree: true, characterData: true })
  painted.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  const leave = () => {
    const at = crumb?.textContent ?? '', above = root().querySelector<HTMLElement>('[data-crew-crumb]')
    root().querySelectorAll('[data-crew-rail][aria-current], [data-role-new][aria-current]').forEach(x => { if (x.querySelector('strong, b, span')?.textContent !== at && !x.textContent!.includes(at)) x.removeAttribute('aria-current') })
    if (above && !port().all().some(o => o.title === at)) above.hidden = true
    kept.disconnect()
  }
  const kept = new MutationObserver(() => box.checkVisibility() ? place() : leave())
  if (crumb) kept.observe(crumb, { childList: true, characterData: true, subtree: true })
  kept.observe(root().querySelector('[role=tree]')!, { subtree: true, attributes: true, attributeFilter: ['aria-current'] })
  away = () => { seen.disconnect(); painted.disconnect(); kept.disconnect(); away = () => {} }
  drawLook(); drawFacts(); drawStarts(); drawSteps()
  setTimeout(place)
}

// Folders of the project, each with how many files are in it now.
function pickFiles(at: Element, now: () => string[], set: (areas: string[]) => void) {
  const all = port().project, folders = [...new Set(all.flatMap(f => { const p = f.split('/'); return p.slice(1).map((_, i) => p.slice(0, i + 1).join('/') + '/') }))].sort()
  const p = panel(at, 'Files', `<input type="text" placeholder="Find a folder or file" aria-label="Find a folder or file" autocomplete="off" spellcheck="false"><div data-role-files role="group" aria-label="Folders"></div><p role="status"></p>`)
  const input = p.box.querySelector('input')!, into = p.box.querySelector<HTMLElement>('[data-role-files]')!, says = p.box.querySelector('p')!
  const fill = () => {
    const word = input.value.trim().toLowerCase(), areas = now(), found = word ? [...folders, ...all].filter(f => f.toLowerCase().includes(word)).slice(0, 40) : folders
    const row = (area: string, name: string, n: number, deep = 0, inside = false) => `<button type="button" role="checkbox" data-area="${e(area)}" data-deep="${deep}" aria-checked="${area ? areas.includes(area) || inside : !areas.length}"${inside ? ' data-inside' : ''}>${icon(area.endsWith('/') || !area ? 'folder' : 'file')}<span>${e(name)}</span><i>${n}</i>${icon('check')}</button>`
    put(into, (word ? '' : row('', 'Any file', all.length)) + found.map(f => row(f, word ? f : f.split('/').at(-2)! + '/', covered([f], all).length, word ? 0 : f.split('/').length - 2, areas.some(a => a !== f && f.startsWith(a)))).join('') || `<p>Nothing is called “${e(word)}”.</p>`)
    says.textContent = areas.length ? `${files(covered(areas, all).length)} match now. New ones in the same folders count too.` : `Any of the ${all.length} files.`
  }
  input.oninput = fill
  into.onclick = ev => {
    const b = (ev.target as Element).closest<HTMLElement>('[data-area]')
    if (!b || 'inside' in b.dataset) return
    const a = b.dataset.area!, areas = now()
    set(!a ? [] : areas.includes(a) ? areas.filter(x => x !== a) : [...areas.filter(x => !x.startsWith(a)), a])
    fill()
  }
  p.box.onkeydown = ev => {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return
    const stops = [input, ...into.querySelectorAll<HTMLElement>('button')], i = stops.indexOf(document.activeElement as HTMLElement)
    ev.preventDefault()
    stops[(i + (ev.key === 'ArrowDown' ? 1 : -1) + stops.length) % stops.length].focus()
  }
  fill()
  p.place()
  into.querySelector('[aria-checked=true]')?.scrollIntoView({ block: 'center' })
  input.focus()
}

// ---- What he sees when one steps in: the same line on a step, on a pull request, and in the conversation ----
const titled = (name: string) => named(name)?.title ?? name
const waits = (a: Ask) => a.holds && a.state !== 'clear' && a.state !== 'skipped'
// One line for each: who, how it stands, and whether it holds. The line opens the review, where the rest is.
function line(a: Ask): string {
  const who = e(titled(a.role)), n = files(a.files.length), step = a.of === 'step'
  const [mark, words] = a.state === 'reviewing' && a.was ? ['running', `${who} is reading ${files(a.new!.length)} that changed since it began`]
    : a.state === 'reviewing' ? ['running', `${who} is reviewing ${n}`]
    : a.state === 'queued' ? ['ring', `${who} reviews this next`]
    : a.state === 'found' ? ['refused', `${who} found ${a.found!.length === 1 ? 'one thing' : a.found!.length + ' things'} to change`]
    : a.state === 'clear' ? ['done', `${who} found nothing to change`]
    : a.state === 'stuck' ? ['held', `${who} can’t start`]
    : ['blocked', `Went on without ${who}’s review`]
  const hold = a.state === 'clear' ? '' : a.state === 'skipped' ? 'Skipped' : a.holds ? step ? 'The step waits for this' : 'Merging waits for this' : step ? 'Doesn’t hold the step' : 'Doesn’t hold the merge'
  return `<div data-ask="${a.id}" data-state="${a.state}">${face(a.role, titled(a.role), 'thread')}<div><button type="button" data-ask-does="talk">${icon(mark as 'done')}<span>${words}</span></button>
    ${a.state === 'found' ? `<ol>${a.found!.map(f => `<li>${e(f)}</li>`).join('')}</ol><small>${e(titled(a.by))} is fixing ${a.found!.length === 1 ? 'it' : a.found!.length === 2 ? 'both' : 'them'}.</small>` : ''}</div>
    <span>${hold}</span>${a.state === 'skipped' ? '<button type="button" data-ask-does="undo">Undo</button>' : waits(a) || a.state === 'stuck' ? `<button type="button" data-ask-does="more" aria-haspopup="menu" aria-label="More for ${who}’s review">${icon('more')}</button>` : ''}</div>`
}

// Under Needs you: one line for a cause, whatever number of steps wait behind it.
const things = (all: Ask[]) => { const steps = all.filter(a => a.of === 'step').length; return list([...steps ? [steps + (steps === 1 ? ' step' : ' steps')] : [], ...all.filter(a => a.of === 'pull').map(a => a.on)]) }
const causes = () => { const all = new Map<string, Ask[]>(); for (const a of port().asks()) if (a.state === 'stuck' && a.holds) { const k = a.role + ' ' + a.cause; all.set(k, [...all.get(k) ?? [], a]) } return [...all.values()] }
board.held = voyage => voyage && voyage !== 'harbor' ? 0 : causes().length
board.needs = () => causes().map((all, i) => `<li data-role-need="${all.map(a => a.id).join(' ')}">${icon('diamond').replace(/^/, '<span data-diamond>')}</span><div><p>${e(titled(all[0].role))} can’t start: ${e(all[0].cause!)}. ${things(all)} ${all.length === 1 ? 'waits' : 'wait'}.</p></div>
  <div><button type="button"${i ? '' : ' class="primary"'} data-ask-does="again">Try again</button><button type="button" data-ask-does="without">Go on without it</button></div></li>`).join('')
board.gone = () => {
  const all = new Map<string, Ask[]>()
  for (const a of port().asks()) if (a.state === 'skipped' && a.skipped) all.set(a.skipped, [...all.get(a.skipped) ?? [], a])
  return all.size ? `<ul data-role-gone-on>${[...all.values()].map(x => `<li data-role-need="${x.map(a => a.id).join(' ')}"><span>${things(x)} went on without ${e(titled(x[0].role))}’s review.</span><button type="button" data-ask-does="undo">Undo</button></li>`).join('')}</ul>` : ''
}
const of = (kind: Ask['of'], on: string) => port().asks().filter(a => a.of === kind && a.on === on)
board.step = id => of('step', id).map(line).join('')
board.pulls = () => {
  const p = port().pull, asks = of('pull', '#' + p.n)
  return `<section data-role-pull aria-labelledby="role-pull"><h2 id="role-pull">Pull requests</h2><article><h3><span>#${p.n}</span> ${e(p.title)}</h3><p>Waits for</p><ul>${p.waits.map(([mark, name, says]) => `<li data-mark="${mark}">${icon(mark as 'done')}<span>${e(name)}</span><small>${e(says)}</small></li>`).join('')}</ul>${asks.map(line).join('')}</article></section>`
}
board.ask = item => {
  const i = item as { kind: string; ask?: string }, a = i.kind === 'asked' && port().asks().find(x => x.id === i.ask)
  if (!a) return i.kind === 'asked' ? ' ' : ''
  const w = a.triggers.flatMap(x => named(x.role)?.triggers.find(t => t.id === x.id) ?? []), other = a.triggers[0].role !== a.role, kinds = [...new Set(w.map(t => t.when))]
  return `<li data-role-asked="${a.id}"><p><strong>${a.state === 'queued' ? 'To review next' : 'Asked to review'}</strong><time>${clock(a.at)}</time></p><h2>${e(a.of === 'step' ? port().plan[a.on] : a.on + ' ' + port().pull.title)}</h2>
    <p>${w.length ? 'Because ' + list(kinds.map(k => `${k === 'step' ? 'a step finished' : 'a pull request got new commits'} and changed ${areaWords([...new Set(w.filter(t => t.when === k).flatMap(t => t.areas))])}`)) + '.' : ''}${w.length > 1 ? ' One review covers both triggers.' : ''}${a.for ? ` ${e(titled(a.for))} did this work, so ${e(titled(a.role))} reads it.` : ''}</p>
    <ul>${a.files.map(f => `<li>${icon('file')}<span>${e(f)}</span>${a.new?.includes(f) ? '<small>Changed again</small>' : ''}</li>`).join('')}</ul><p>The work at ${a.commit}. ${a.was ? `What was read at ${a.was} still counts where nothing changed. ` : ''}${!a.holds ? 'Nothing waits for the answer.' : a.of === 'step' ? 'The step waits for the answer.' : 'Merging waits for the answer.'}</p>
    <div><button type="button" data-ask="${a.id}" data-ask-does="place">Open the ${a.of === 'step' ? 'step' : 'pull request'}</button><button type="button" data-ask="${a.id}" data-ask-does="why">${other ? `Open ${e(titled(a.triggers[0].role))}’s trigger` : 'Open the trigger'}</button></div></li>`
}

// ---- The ways in ----
const begin = (): void => {
  if (!root().querySelector('[data-crew-rail]')) return void setTimeout(begin, 40)
  for (const r of port().all()) show(r)
  const add = document.createElement('li')
  add.className = 'nav'
  add.dataset.roleNew = ''
  add.tabIndex = -1
  add.setAttribute('role', 'treeitem')
  add.innerHTML = icon('plus') + '<span>New crew member</span>'
  add.onclick = () => openRole(port().create().name)
  const tree = root().querySelector('[role=tree]')!
  const set = () => { const last = [...tree.querySelectorAll('[data-crew-rail]')].at(-1); if (last && last.nextElementSibling !== add) last.after(add) }
  new MutationObserver(set).observe(tree, { childList: true })
  set()
  root().addEventListener('click', ev => {
    const el = ev.target as Element, role = el.closest<HTMLElement>('[data-role-open]')?.dataset.roleOpen, does = el.closest<HTMLElement>('[data-ask-does]')?.dataset.askDoes
    if (role) return openRole(role)
    if (!does) return
    ev.stopPropagation()
    const line = el.closest<HTMLElement>('[data-ask]'), ids = line ? [line.dataset.ask!] : el.closest<HTMLElement>('[data-role-need]')!.dataset.roleNeed!.split(' ')
    const a = port().asks().find(x => x.id === ids[0])!
    // The answer is drawn where the question was, and the keyboard stays with it.
    const settle = (how: 'again' | 'without' | 'undo') => {
      port().settle(ids, how)
      const at = line ? `[data-ask="${ids[0]}"][data-state] ` : '', then = how === 'without' ? '[data-ask-does=undo]' : line ? '[data-ask-does=talk]' : how === 'undo' ? '[data-ask-does=again]' : ''
      const go = () => {
        const looks = then ? [(line ? at : '[data-role-need] ') + then] : [`[data-ask="${ids[0]}"][data-state] [data-ask-does=talk]`, 'main [data-home-continue]']
        looks.map(x => [...root().querySelectorAll<HTMLElement>(x)].find(y => y.checkVisibility())).find(Boolean)?.focus({ preventScroll: true })
      }
      go(); setTimeout(go, 60)
    }
    if (does === 'talk') { talk(a.role); setTimeout(() => root().querySelector(`[data-role-asked="${a.id}"]`)?.scrollIntoView({ block: 'start' }), 300) }
    else if (does === 'place') { rolePage.voyage('harbor'); setTimeout(() => root().querySelector(`[data-ask="${a.id}"][data-state]`)?.scrollIntoView({ block: 'center' }), 250) }
    else if (does === 'why') openRole(a.triggers[0].role)
    else if (does === 'more') choose(el.closest('[data-ask-does]')!, 'This review', [...a.state === 'stuck' ? [{ name: 'Try again', run: () => settle('again') }] : [], ...a.holds ? [{ name: 'Go on without it', what: a.of === 'step' ? 'The step counts as done, marked as skipped' : 'It can merge, marked as skipped', run: () => settle('without') }] : []])
    else settle(does as 'again')
  }, true)
}
setTimeout(begin)
