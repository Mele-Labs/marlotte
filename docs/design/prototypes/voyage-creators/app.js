// The prototype's interface. State is one config plus the current view. Art comes from art-crew.js and art-scene.js.
(function () {
  const C = VoyageCore, S = VoyageScene, P = VoyageCrew, { VOYAGES, RAIL, NAMES, GALLERY } = VoyageFixtures
  const $ = (id) => document.getElementById(id), root = document.documentElement
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
  const state = { config: null, view: 'create', part: 'scene', open: null, theme: 'midnight', reduce: 'system', size: 'desktop', voyage: 'active', refused: null, answer: null, words: '', recorded: false, extra: 0, sets: null }
  const past = [], future = []
  const systemReduce = matchMedia('(prefers-reduced-motion: reduce)')

  const world = () => C.worldOf(state.config)
  const partName = (p) => (C.kind(p) === 'crew' ? NAMES[Number(p.split('.')[1]) - 1] : p === 'ship' ? C.WORLDS[world()].ship : C.SCHEMA[p].label)
  const crewParts = C.PARTS.filter((p) => C.kind(p) === 'crew')

  /* ---------- Words for the artwork ---------- */
  const low = (s) => s.toLowerCase()
  const VEHICLE = { nautical: ['rig', 'hull', 'sails'], space: ['drive', 'hull', 'panels'], forest: ['', 'paint', 'cloth'] }
  function describe(part, art) {
    const t = art[part], k = C.kind(part), word = (trait) => C.labelOf(`${part}.${trait}`, t[trait], art.world), w = (trait) => low(word(trait))
    if (k === 'look') return `${word('palette')} palette, ${w('emblem')} emblem`
    if (k === 'scene') return `${word('place')}${t.landmark === 'none' ? '' : `, ${w('landmark')}`}, ${w('sky')}${w('sky') === 'clear' ? ' sky' : ''}`
    if (k === 'ship') {
      const [rig, hull, cloth] = VEHICLE[art.world], drive = w('rig')
      return `${word('hull')} with ${drive}${rig && !drive.endsWith(rig) ? ' ' + rig : ''}, ${w('paint')} ${hull}, ${w('canvas')} ${cloth}`
    }
    return [word('species'), `${w('coat')} coat`, t.headwear !== 'none' && w('headwear'), t.eyewear !== 'none' && w('eyewear'), `${w('colour')} ${w('neckwear')}`].filter(Boolean).join(', ')
  }

  /* ---------- Artwork as images, cached by what is drawn ---------- */
  const cache = new Map()
  function uri(key, make) {
    if (!cache.has(key)) { if (cache.size > 400) cache.clear(); cache.set(key, 'data:image/svg+xml,' + encodeURIComponent(make())) }
    return cache.get(key)
  }
  const crewSvg = (t, emblem) => S.svg(512, 512, P.crew(t, emblem, 'c'))
  const shipSvg = (art, theme) => S.svg(800, 600, S.ship(art.ship, art.look, theme, { id: 's' }))
  const sceneSvg = (art, theme) => S.scene(art.scene, art.look, theme, art.ship, '')
  function draw(part, art, theme = state.theme) {
    const k = C.kind(part)
    if (k === 'crew') return uri(JSON.stringify([art[part], art.look.emblem]), () => crewSvg(art[part], art.look.emblem))
    if (k === 'ship') return uri(JSON.stringify([art.ship, art.look, theme]), () => shipSvg(art, theme))
    return uri(JSON.stringify([art.scene, art.ship, art.look, theme, 'scene']), () => sceneSvg(art, theme))
  }
  const img = (src, cls, alt = '', more = '') => `<img class="${cls}" src="${src}" alt="${esc(alt)}" decoding="sync" draggable="false" ${more}>`
  const portrait = (part, art, cls = '', alt = '') => img(draw(part, art), 'portrait ' + cls, alt)

  const icon = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`
  const ICON = {
    reroll: icon('M13 8a5 5 0 1 1-1.6-3.7M13 2v3.2H9.8'),
    lock: icon('M4 7h8v6H4zM5.5 7V5a2.5 2.5 0 0 1 5 0v2'),
    unlock: icon('M4 7h8v6H4zM5.5 7V4.6a2.5 2.5 0 0 1 4.7-1.2'),
    undo: icon('M3 6h6.5a3.5 3.5 0 0 1 0 7H6M3 6l3-3M3 6l3 3'),
    redo: icon('M13 6H6.5a3.5 3.5 0 0 0 0 7H10M13 6l-3-3M13 6l-3 3'),
  }

  /* ---------- State changes ---------- */
  function change(next, said) {
    if (C.stringify(next, 0) === C.stringify(state.config, 0)) return
    past.push(state.config); if (past.length > 200) past.shift()
    future.length = 0
    state.config = next
    render(); say(said)
  }
  function step(from, to, said) {
    if (!from.length) return
    to.push(state.config); state.config = from.pop()
    render(); say(said)
  }
  const say = (text) => { $('live').textContent = ''; requestAnimationFrame(() => { $('live').textContent = text || '' }) }
  const BIRDS = 'heron tern plover curlew petrel gannet dunlin knot avocet fulmar skua turnstone'.split(' ')
  const HUES = 'amber slate russet pewter sable copper ivory cobalt umber sorrel ochre teal'.split(' ')
  const newSeed = () => { const [a, b, n] = crypto.getRandomValues(new Uint32Array(3)); return `${HUES[a % HUES.length]}-${BIRDS[b % BIRDS.length]}-${n % 1000}` }

  function save() {
    const q = new URLSearchParams({ view: state.view, part: state.part, art: C.stringify(state.config, 0) })
    history.replaceState(null, '', '#' + q)
  }
  function load() {
    const q = new URLSearchParams(location.hash.slice(1))
    if (['create', 'voyage', 'gallery'].includes(q.get('view'))) state.view = q.get('view')
    if (C.PARTS.includes(q.get('part'))) state.part = q.get('part')
    try { state.config = C.parse(q.get('art') || '') } catch { state.config = C.create(GALLERY[0]) }
  }

  /* ---------- Create ---------- */
  function seg(name, value, options) {
    return options.map(([v, l]) => `<button type="button" data-do="${name}" data-v="${v}" data-k="${name}-${v}" aria-pressed="${v === value}">${l}</button>`).join('')
  }
  const worlds = (name, value) => `<div class="seg worlds" role="group" aria-label="World">${seg(name, value, Object.entries(C.WORLDS).map(([w, { label }]) => [w, label]))}</div>`
  const undoPair = () => `<span class="pair"><button type="button" class="icon" data-do="undo" data-k="undo" aria-label="Undo" title="Undo" ${past.length ? '' : 'disabled'}>${ICON.undo}</button><button type="button" class="icon" data-do="redo" data-k="redo" aria-label="Redo" title="Redo" ${future.length ? '' : 'disabled'}>${ICON.redo}</button></span>`
  function setbar() {
    return `${worlds('world', world())}<form class="seed" data-form="seed"><label for="seed">Seed</label><input id="seed" name="seed" data-k="seed" value="${esc(state.config.seed)}" title="${esc(state.config.seed)}" maxlength="48" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go"></form>
      <button type="button" class="primary" data-do="set" data-k="set">Reroll set</button>
      ${undoPair()}
      <button type="button" class="io" data-do="io" data-k="io">Import or export</button>`
  }
  const thumb = (part, art) => {
    if (part === 'look') { const p = S.PALETTE[art.look.palette]; return `<svg class="thumb" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="4" fill="${p[state.theme].top}"/>${P.emblem(art.look.emblem, 24, 24, 0.85, p[state.theme].disc)}</svg>` }
    return img(draw(part, art), 'thumb ' + C.kind(part))
  }
  function parts(art) {
    const row = (p) => `<button type="button" data-do="part" data-v="${p}" data-k="part-${p}" aria-pressed="${p === state.part}">${thumb(p, art)}<span>${partName(p)}</span></button>`
    return ['scene', 'ship', ...crewParts, 'look'].map(row).join('')
  }
  function figure(art) {
    const p = state.part, k = C.kind(p), alt = describe(p, art)
    if (k === 'crew') return portrait(p, art, 'large', alt)
    if (k === 'ship') return img(draw(p, art), 'ship-large', alt)
    return img(draw(p, art), 'banner', k === 'look' ? 'The illustration in this palette' : alt)
  }
  function about(art) {
    const p = state.part, k = C.kind(p), keys = C.keysOf(p), all = keys.every((x) => C.locked(state.config, x))
    const other = state.theme === 'midnight' ? 'fieldnotes' : 'midnight', otherName = other === 'midnight' ? 'Midnight' : 'Fieldnotes'
    const uses = {
      crew: () => [[72, 'Profile'], [36, 'Plan and roster'], [24, 'Inline']].map(([n, l]) => `<figure><span class="use">${portrait(p, art, 's' + n)}</span><figcaption>${l}</figcaption></figure>`).join(''),
      scene: () => `<figure class="grow">${img(draw(p, art, other), 'banner')}<figcaption>${otherName}</figcaption></figure><figure>${img(draw(p, art), 'crop')}<figcaption>Phone</figcaption></figure>`,
      ship: () => `<figure class="grow">${img(draw('scene', art), 'banner')}<figcaption>In the illustration</figcaption></figure>`,
      look: () => `<figure class="grow row">${crewParts.map((c) => portrait(c, art, 's72', partName(c))).join('')}${img(draw('ship', art), 'ship-small', partName('ship'))}</figure>`,
    }[k]()
    return `<div class="title"><div><h1>${partName(p)}</h1><p>${describe(p, art)}</p></div>
      <div class="acts"><button type="button" data-do="partroll" data-k="partroll" ${all ? 'disabled' : ''}>Reroll ${k === 'crew' ? partName(p) : low(partName(p))}</button><button type="button" data-do="lockall" data-k="lockall">${all ? 'Unlock all' : 'Lock all'}</button>${k === 'look' ? '' : '<button type="button" data-do="svg" data-k="svg">Save SVG</button>'}</div></div>
      <div class="uses">${uses}</div>`
  }
  function option(key, v, label, art) {
    const [part, trait] = C.split(key), on = art[part][trait] === v
    const with_ = { ...art, [part]: { ...art[part], [trait]: v } }
    let pic
    if (trait === 'emblem') pic = `<svg class="thumb" viewBox="0 0 48 48" aria-hidden="true">${P.emblem(v, 24, 24, 0.95, 'currentColor')}</svg>`
    else pic = img(draw(part, with_), 'opt ' + (part === 'look' ? 'scene' : C.kind(part)))
    return `<button type="button" data-do="pick" data-key="${key}" data-v="${v}" data-k="pick-${key}-${v}" aria-pressed="${on}">${pic}<span>${label}</span></button>`
  }
  function traits(art) {
    return C.keysOf(state.part).map((key) => {
      const [, trait] = C.split(key), label = C.nameOf(key, world())
      const on = C.locked(state.config, key), open = state.open === key, v = C.value(state.config, key)
      const val = C.isNumber(key)
        ? `<span class="num"><label for="n-${key}">${label}</label><input id="n-${key}" type="number" inputmode="numeric" min="1" max="${C.optionsOf(key)}" value="${v}" data-key="${key}" data-k="n-${key}" ${state.refused === key ? `aria-invalid="true" aria-describedby="why-${key}"` : ''}></span>`
        : `<button type="button" class="val" data-do="open" data-key="${key}" data-k="open-${key}" aria-expanded="${open}"><span>${label}</span><b>${C.labelOf(key, v, world())}</b></button>`
      return `<li${on ? ' class="locked"' : ''}><div class="trait">${val}<button type="button" class="icon" data-do="roll" data-key="${key}" data-k="roll-${key}" aria-label="Reroll ${low(label)}" title="Reroll ${low(label)}" ${on ? 'disabled' : ''}>${ICON.reroll}</button><button type="button" class="icon lock" data-do="lock" data-key="${key}" data-k="lock-${key}" aria-label="Lock ${low(label)}" title="${on ? 'Unlock' : 'Lock'} ${low(label)}" aria-pressed="${on}">${on ? ICON.lock : ICON.unlock}</button></div>${state.refused === key ? `<p class="why" id="why-${key}">Use a whole number from 1 to ${C.optionsOf(key)}</p>` : ''}
        ${open ? `<div class="options ${trait === 'emblem' ? 'crew' : state.part === 'look' ? 'scene' : C.kind(state.part)}" role="group" aria-label="${label}">${C.optionsOf(key, world()).map(([o, l]) => option(key, o, l, art)).join('')}</div>` : ''}</li>`
    }).join('')
  }

  /* ---------- In a Voyage ---------- */
  const reduced = () => state.reduce === 'on' || (state.reduce === 'system' && systemReduce.matches)
  /** The example Voyage with the steps finished here applied: `state.extra` counts presses of "Finish a step". */
  function current() {
    const v = VOYAGES[state.voyage]
    if (!v.steps) return { ...v, busy: v.working !== null, fraction: null, canFinish: false }
    const steps = v.steps.map((s) => ({ ...s })), next = (status) => steps.find((s) => s.status === status)
    for (let i = 0; i < state.extra; i++) {
      const s = steps.find((x) => x.status !== 'Done')
      if (!s) break
      s.status = 'Done'
      if (!next('Working') && next('Not started')) next('Not started').status = 'Working'
    }
    const done = steps.filter((s) => s.status === 'Done').length, all = done === steps.length
    return {
      ...v, steps, done, busy: !!next('Working'), fraction: done / steps.length, canFinish: !all && v.status !== 'On hold',
      status: v.status || (all && !(v.needs && !state.recorded) ? 'Done' : undefined),
      brief: state.extra && v.later ? [v.brief[0], v.later] : v.brief,
    }
  }
  const moving = () => state.view === 'voyage' && current().busy && !reduced()
  /** Sky, land and foreground are still images. The water and the ship are live SVG between them. */
  const compose = (art, fraction) => S.compose(art.scene, art.look, state.theme, art.ship, 'hero', fraction)
  function hero(art, fraction) {
    const label = `${describe('scene', art)}. ${describe('ship', art)}.`, c = compose(art, fraction), slice = 'preserveAspectRatio="xMidYMid slice"'
    const still = (n, body) => img(uri(JSON.stringify([art.scene, art.look, state.theme, n]), () => S.svg(S.W, S.H, body, '', slice)), '')
    const live = (body) => S.svg(S.W, S.H, body, '', slice + ' aria-hidden="true"')
    return `<div class="hero" role="img" aria-label="${esc(label)}">${still('sky', c.defs + c.sky)}${live(c.waves)}${still('land', c.defs + c.land)}${live(c.glints + c.vessel)}${still('front', c.front)}</div>`
  }
  /** The ship travels once, from where it was to where the finished step puts it. A wagon's wheels turn that far and stop. */
  function sail(from, to) {
    if (reduced() || from === to) return
    const once = { duration: 1600, easing: 'cubic-bezier(.4, 0, .2, 1)' }
    document.querySelector('.vessel').animate([{ transform: `translateX(${from - to}px)` }, { transform: 'none' }], once)
    for (const w of document.querySelectorAll('.vessel .wheel')) w.animate([{ transform: `rotate(${(from - to) / (w.dataset.r * 0.6)}rad)` }, { transform: 'rotate(0rad)' }], once)
  }
  function holder(i, art, live) {
    const p = crewParts[i]
    return live ? S.svg(512, 512, P.crew(art[p], art.look.emblem, 'live' + i), '', 'class="portrait s36 alive" aria-hidden="true"') : portrait(p, art, 's36')
  }
  const answered = () => state.answer !== null || state.words.trim() !== ''
  function needs(v) {
    const n = !state.recorded && v.needs
    if (!n) return '<p class="needs" id="needs" tabindex="-1">Nothing needs you</p>'
    return `<section class="needs ask" aria-labelledby="needs-title"><h2 id="needs-title"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1 11 6 6 11 1 6Z"/></svg>Needs you<kbd>⌘⇧D</kbd></h2>
      <fieldset><legend>${n.question}</legend><p>${n.context}</p>${n.options.map((o, i) => `<label class="choice"><input type="radio" name="answer" value="${i}" data-k="answer-${i}" ${state.answer === i ? 'checked' : ''}>${o}</label>`).join('')}</fieldset>
      <label class="words">Or in your words<input id="words" data-k="words" value="${esc(state.words)}" autocomplete="off"></label>
      <button type="button" class="primary" data-do="record" data-k="record" ${answered() ? '' : 'disabled'}>Record answer<kbd>⌘↵</kbd></button></section>`
  }
  const HEALTH = { Healthy: ['well', '<circle cx="6" cy="6" r="5"/>'], 'At risk': ['risk', '<path d="M6 .8 11.6 11H.4Z"/>'] }
  function standing(v) {
    const [cls, mark] = HEALTH[v.health.state]
    return `<dl class="standing"><div><dt>Mission</dt><dd>${v.mission}</dd></div><div><dt>Health</dt><dd><span class="health ${cls}"><svg viewBox="0 0 12 12" aria-hidden="true">${mark}</svg>${v.health.state}</span> <span class="reason">${v.health.why}</span></dd></div></dl>`
  }
  function voyage(art) {
    const v = current(), live = moving(), count = (status) => v.steps.filter((s) => s.status === status).length
    const first = '<img class="portrait s36" src="../../../../workspace/design/art/first-mate.neutral.png" alt="">'
    const plan = v.steps && `<section class="plan"><h2>Plan</h2><ol>${v.steps.map((s, i) => `<li><span class="n">${i + 1}</span><span class="what">${s.title}<small>${NAMES[s.who]}</small></span>${s.status ? `<span class="st ${low(s.status).replace(' ', '-')}">${s.status}</span>` : ''}${holder(s.who, art, live && s.status === 'Working')}</li>`).join('')}</ol></section>`
    const now = !v.steps && `<section class="plan"><h2>Crew</h2><ul>${NAMES.map((n, i) => `<li><span class="what">${n}${i === v.working ? `<small>${v.doing}</small>` : ''}</span>${i === v.working ? '<span class="st working">Working</span>' : ''}${holder(i, art, live && i === v.working)}</li>`).join('')}</ul></section>`
    return `<div class="app" data-motion="${live ? 'on' : 'off'}">
      <aside class="rail"><p class="who">${first}<span>First mate</span></p><h2>Voyages</h2><ul>${RAIL.map((t) => `<li${t === v.title ? ' aria-current="page"' : ''}>${t}</li>`).join('')}</ul></aside>
      <article>${hero(art, v.fraction)}<div class="body">
        <h1>${v.title}</h1><p class="goal">${v.goal}</p>
        ${v.steps ? `<div class="progress"><p>${v.status ? `<b>${v.status}</b>` : ''}<span>${count('Done')} of ${v.steps.length} steps done${count('Reported done') ? `, ${count('Reported done')} reported done` : ''}</span></p><span class="bar" aria-hidden="true">${v.steps.map((s) => `<i class="${{ Done: 'd', 'Reported done': 'r', Working: 'w' }[s.status] || ''}"></i>`).join('')}</span></div>` : standing(v)}
        ${VOYAGES[state.voyage].status === 'Done' ? '' : needs(v)}
        <div class="cols"><section class="brief"><h2>Briefing</h2>${v.brief.map((b) => `<p>${b}</p>`).join('')}</section>${plan || now}</div>
      </div></article></div>`
  }
  function voyagebar() {
    const sel = (name, label, value, options) => `<label class="sel">${label}<select data-sel="${name}" data-k="${name}">${options.map(([v, l]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`
    return `<div class="seg sizes" role="group" aria-label="Size">${seg('size', state.size, [['desktop', 'Desktop'], ['390', '390'], ['360', '360']])}</div>
      ${worlds('world', world())}${sel('voyage', 'Example', state.voyage, Object.entries(VOYAGES).map(([k, v]) => [k, v.label]))}${sel('reduce', 'Reduce motion', state.reduce, [['system', 'System'], ['on', 'On'], ['off', 'Off']])}
      <button type="button" data-do="advance" data-k="advance" ${current().canFinish ? '' : 'disabled'}>Finish a step</button>
      <button type="button" data-do="set" data-k="set">Reroll set</button>${undoPair()}`
  }

  /* ---------- Gallery ---------- */
  function gallery() {
    const shown = state.sets || world(), sets = GALLERY.map((seed) => [seed, C.resolve(C.create(seed, shown))])
    const open = (seed, part, body, name) => `<button type="button" data-do="use" data-seed="${seed}" data-v="${part}" data-k="use-${seed}-${part}" aria-label="${esc(name)}">${body}</button>`
    return `<div class="over"><h1>Ten sets</h1>${worlds('sets', shown)}</div><div class="sets">${sets.map(([seed, art]) => `<section aria-label="${seed}">${open(seed, 'scene', img(draw('scene', art), 'banner'), `${seed} illustration: ${describe('scene', art)}`)}
      <div><h2>${seed}</h2>${crewParts.map((p) => open(seed, p, portrait(p, art), `${seed}, ${partName(p)}: ${describe(p, art)}`)).join('')}</div></section>`).join('')}</div>
      <h1>${C.WORLDS[shown].ship}</h1><div class="ships">${sets.map(([seed, art]) => open(seed, 'ship', img(draw('ship', art), '') + `<span>${C.labelOf('ship.hull', art.ship.hull, shown)}, ${low(C.labelOf('ship.rig', art.ship.rig, shown))}</span>`, `${seed} ${low(C.WORLDS[shown].ship.split(' ')[0])}: ${describe('ship', art)}`)).join('')}</div>`
  }

  /* ---------- Import and export ---------- */
  function openConfig() {
    const d = $('config')
    d.innerHTML = `<h2 id="config-title">Import or export</h2><label for="json">Config</label><textarea id="json" spellcheck="false" autocapitalize="off" aria-describedby="json-error">${esc(C.stringify(state.config))}</textarea><p id="json-error" role="alert"></p>
      <div class="acts"><button type="button" data-do="copy">Copy</button><button type="button" data-do="save">Save file</button><label class="file" tabindex="-1"><input type="file" id="file" accept=".json,application/json">Open file</label><span class="gap"></span><button type="button" data-do="close">Cancel</button><button type="button" class="primary" data-do="load">Use config</button></div>`
    d.showModal()
  }
  function download(name, text, type) {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type }))
    a.href = url; a.download = name; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const slug = () => state.config.seed.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'set'
  async function copy() {
    const box = $('json')
    let ok = true
    try { await navigator.clipboard.writeText(box.value) } catch { box.select(); ok = document.execCommand('copy') }
    const b = document.querySelector('[data-do=copy]')
    if (b) b.textContent = ok ? 'Copied' : 'Press ⌘C'
    say(ok ? 'Config copied' : 'Config selected')
  }

  /* ---------- Rendering: replace a region only when its markup changed ---------- */
  function put(el, html) {
    if (!el || el.__html === html) return
    el.__html = html; el.innerHTML = html
  }
  const frames = {
    create: '<div id="setbar" class="setbar"></div><div class="create"><div id="parts" class="parts" role="group" aria-label="Artwork"></div><section class="preview"><div id="figure" class="figure"></div><div id="about" class="about"></div></section><ul id="traits" class="traits" aria-label="Traits"></ul></div>',
    voyage: '<div id="voyagebar" class="setbar"></div><div id="stage" class="stage"></div>',
    gallery: '<div id="gallery" class="gallery"></div>',
  }
  function render() {
    const key = document.activeElement?.dataset?.k, art = C.resolve(state.config)
    root.dataset.theme = state.theme; root.dataset.reduce = reduced() ? 'on' : 'off'
    put($('views'), ['create:Create', 'voyage:In a Voyage', 'gallery:Gallery'].map((s) => s.split(':')).map(([v, l]) => `<button type="button" data-do="view" data-v="${v}" data-k="view-${v}" ${v === state.view ? 'aria-current="page"' : ''}>${l}</button>`).join(''))
    put($('appearance'), seg('theme', state.theme, [['midnight', 'Midnight'], ['fieldnotes', 'Fieldnotes']]))
    const main = $('main')
    if (main.dataset.view !== state.view) { main.dataset.view = state.view; main.innerHTML = frames[state.view]; scrollTo(0, 0) }
    if (state.view === 'create') {
      const f = $('figure'), strip = $('parts'), left = strip.scrollLeft
      f.className = 'figure ' + C.kind(state.part)
      put($('setbar'), setbar()); put(strip, parts(art)); put(f, figure(art)); put($('about'), about(art)); put($('traits'), traits(art))
      strip.scrollLeft = left
    } else if (state.view === 'voyage') {
      $('stage').dataset.size = state.size
      put($('voyagebar'), voyagebar()); put($('stage'), voyage(art))
      if (reduced()) document.querySelectorAll('.vessel, .vessel .wheel').forEach((el) => el.getAnimations().forEach((x) => x.cancel()))
    } else put($('gallery'), gallery())
    if (key && document.activeElement?.dataset?.k !== key) {
      const back = document.querySelector(`[data-k="${CSS.escape(key)}"]`)
      const other = { undo: 'redo', redo: 'undo', advance: 'set' }[key], to = back?.disabled && other ? document.querySelector(`[data-k="${other}"]`) : back
      if (to && !to.disabled) to.focus({ preventScroll: true })
    }
    save()
  }

  /* ---------- Input ---------- */
  const after = (key) => `${C.nameOf(key, world())}: ${C.labelOf(key, C.value(state.config, key), world())}`
  const actions = {
    view: (d) => { state.view = d.v; state.open = null; state.sets = null; render() },
    world: (d) => change(C.changeWorld(state.config, d.v), `World: ${C.WORLDS[d.v].label}`),
    sets: (d) => { state.sets = d.v; render(); say(`World: ${C.WORLDS[d.v].label}`) },
    theme: (d) => { state.theme = d.v; render() },
    size: (d) => { state.size = d.v; render() },
    part: (d) => { state.part = d.v; state.open = null; state.refused = null; render(); document.querySelector(`[data-k="part-${d.v}"]`).scrollIntoView({ block: 'nearest', inline: 'nearest' }) },
    set: () => { change(C.rerollSet(state.config, newSeed()), ''); say(`New set, seed ${state.config.seed}`) },
    undo: () => step(past, future, 'Undone'),
    redo: () => step(future, past, 'Redone'),
    partroll: () => { change(C.rerollPart(state.config, state.part)); say(describe(state.part, C.resolve(state.config))) },
    lockall: () => {
      const keys = C.keysOf(state.part), on = !keys.every((k) => C.locked(state.config, k))
      change(keys.reduce((c, k) => C.lock(c, k, on), state.config), on ? 'All locked' : 'All unlocked')
    },
    open: (d) => { state.open = state.open === d.key ? null : d.key; render() },
    pick: (d) => { change(C.edit(state.config, d.key, d.v)); say(after(d.key)) },
    roll: (d) => { change(C.rerollTrait(state.config, d.key)); say(after(d.key)) },
    lock: (d) => { const on = !C.locked(state.config, d.key); change(C.lock(state.config, d.key, on), on ? 'Locked' : 'Unlocked') },
    use: (d) => { const next = C.create(d.seed, state.sets || world()); state.view = 'create'; state.part = d.v; state.open = null; state.sets = null; change(next, `Opened ${d.seed}`); render(); document.querySelector(`[data-k="part-${d.v}"]`).focus() },
    advance: () => {
      const art = C.resolve(state.config), at = () => compose(art, current().fraction).shipX, from = at()
      state.extra++; render(); sail(from, at())
      const v = current()
      say(`${v.done} of ${v.steps.length} steps done`)
    },
    record: () => { state.recorded = true; render(); $('needs').focus(); say('Answer recorded') },
    svg: () => {
      const art = C.resolve(state.config), k = C.kind(state.part)
      const text = k === 'crew' ? crewSvg(art[state.part], art.look.emblem) : k === 'ship' ? shipSvg(art, state.theme) : sceneSvg(art, state.theme)
      download(`${slug()}-${low(partName(state.part)).replace(/ /g, '-')}${k === 'crew' ? '' : '-' + state.theme}.svg`, text, 'image/svg+xml')
    },
    io: openConfig,
    copy,
    save: () => download(`${slug()}.voyage-art.json`, $('json').value + '\n', 'application/json'),
    close: () => $('config').close(),
    load: () => {
      try { const next = C.parse($('json').value); $('config').close(); change(next, ''); say(`Loaded ${next.seed}`) } catch (e) { $('json-error').textContent = e.message; $('json').focus() }
    },
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) actions[b.dataset.do](b.dataset) })
  document.addEventListener('submit', (e) => {
    e.preventDefault()
    const seed = e.target.seed.value
    if (!seed.trim()) { e.target.seed.value = state.config.seed; return }
    if (seed.trim() !== state.config.seed) { change(C.rerollSet(state.config, seed), ''); say(`New set, seed ${state.config.seed}`) }
  })
  // Leaving a field by pressing a button must not redraw that button before its click arrives.
  let pressed = false
  addEventListener('pointerdown', () => { pressed = true }, true)
  addEventListener('pointerup', () => { pressed = false }, true)
  const settle = (f) => (pressed ? addEventListener('pointerup', () => setTimeout(f), { once: true }) : setTimeout(f))
  document.addEventListener('change', async (e) => {
    const t = e.target
    if (t.dataset.sel) { state[t.dataset.sel] = t.value; if (t.dataset.sel === 'voyage') Object.assign(state, { answer: null, words: '', recorded: false, extra: 0 }); render() }
    else if (t.name === 'answer') { state.answer = Number(t.value); ready() }
    else if (t.name === 'seed') settle(() => { if (t.isConnected) t.form.requestSubmit() })
    else if (t.type === 'number') settle(() => {
      const n = Number(t.value), key = t.dataset.key
      if (t.value !== '' && C.valid(key, n)) { state.refused = null; change(C.edit(state.config, key, n)); say(after(key)); return }
      const why = t.value !== '' || t.validity.badInput
      t.value = C.value(state.config, key); state.refused = why ? key : null; render()
      if (why) say(document.querySelector('.why').textContent)
    })
    else if (t.type === 'file' && t.files[0]) { $('json').value = await t.files[0].text(); $('json-error').textContent = ''; t.value = '' }
  })
  const ready = () => { document.querySelector('[data-do=record]').disabled = !answered() }
  document.addEventListener('input', (e) => { if (e.target.id === 'words') { state.words = e.target.value; ready() } })
  document.addEventListener('keydown', (e) => {
    if ($('config').open) return
    if (e.key === 'Escape' && state.open) { const k = state.open; state.open = null; render(); document.querySelector(`[data-k="open-${CSS.escape(k)}"]`)?.focus(); return }
    if (state.view === 'voyage' && (e.metaKey || e.ctrlKey)) {
      const record = document.querySelector('[data-do=record]')
      if (e.shiftKey && low(e.key) === 'd') { e.preventDefault(); (document.querySelector('[name=answer]:checked, [name=answer]') || $('needs'))?.focus(); return }
      if (e.key === 'Enter' && record && !record.disabled) { e.preventDefault(); actions.record(); return }
    }
    if (!(e.metaKey || e.ctrlKey) || low(e.key) !== 'z' || /INPUT|TEXTAREA/.test(e.target.tagName) || $('config').open) return
    e.preventDefault(); actions[e.shiftKey ? 'redo' : 'undo']()
  })
  systemReduce.addEventListener('change', () => render())
  addEventListener('hashchange', () => { load(); render() })

  load(); render()
})()
