import { decided } from '../../application/decisions'
import { escape as e, icon, type Icon } from '../../design/ui'
import { rove } from '../../components/rail'
import { embeds } from '../database/embeds'
import { mount } from '../database/block'
import { choose } from '../database/pop'
import { toaster } from '../toast'
import { count, day, draftHTML, glyph, lineHTML, now, standing, stateHTML, whose } from './look'
import { followed } from './lookup'
import { port, type Decision, type Follower } from './port'
import { answerFirst, drawing, partByPart } from './use'
import './page'

type Back = { label: string; run(): void }
type Mode = 'change' | 'replace' | 'end'
const el = (html: string) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement }

// The Ship's decisions in the main area: all of them, one of them, or a record being brought in.
export function attachDecisions(root: HTMLElement, leaving: () => Promise<boolean>, ask: (id: string, words: string, text?: string) => void) {
  const get = (s: string) => root.querySelector<HTMLElement>(s)!, main = get('main')
  const pane = el('<section class="decisions" aria-label="Decisions" hidden></section>')
  main.append(pane)
  new ResizeObserver(() => pane.toggleAttribute('data-narrow', pane.clientWidth < 520)).observe(pane)
  const link = el(`<li class="nav" tabindex="-1" role="treeitem" data-ship-decisions>${glyph}<span>Decisions</span></li>`)
  get('nav [data-ship-find]').after(link)
  decided.ask = ask
  port().describe(standing)
  const others = () => [...main.children].filter((x): x is HTMLElement => x !== pane && x instanceof HTMLElement && x.matches('.private,.page,section.journey,section.crew,.pages'))
  const bar = toaster(root, () => {})
  let turn = 0, query = '', at: { id?: string; record?: true; back?: Back } | undefined, block: ReturnType<typeof mount> | undefined, mode: { is: Mode; words: string; by?: string; both?: boolean; allows?: string } | undefined, undo: { id: string; run(): void } | undefined, waiting = false, past = false
  // Two other ways to show what uses a decision, kept only to be compared: ?version=parts and ?version=drawing.
  const VERSION = new URLSearchParams(location.search).get('version')
  let open = new Set<string>()
  const shutParts = new Set<string>()

  function put(html: string) { block?.close(); block = undefined; pane.innerHTML = html }
  async function enter() {
    const mine = ++turn
    if (!(await leaving()) || mine !== turn) return false
    pane.hidden = false
    for (const x of others()) x.hidden = true
    const path = get('.current')
    path.removeAttribute('data-word')
    path.textContent = 'Decisions'
    for (const s of ['[data-crumb]', '[data-crumb-gap]', '[data-crumb-mission]', '[data-crumb-mission-gap]']) get(s).hidden = true
    for (const x of root.querySelectorAll('[data-place],[data-link],nav [role=treeitem][aria-current]')) x.removeAttribute('aria-current')
    link.setAttribute('aria-current', 'page')
    rove(get('nav [role=tree]'))
    return true
  }
  async function show(to: NonNullable<typeof at>) {
    if (!(await enter())) return
    if (to.id !== at?.id) open = new Set()
    undo = undefined
    at = to
    mode = undefined
    draw()
    main.scrollTop = 0
    pane.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true })
  }
  link.onclick = () => { query = ''; void show({}) }
  decided.open = (id, back) => void show({ id, back })
  // Any other place shown puts this one away.
  const away = new MutationObserver(() => { if (pane.hidden || others().every(x => x.hidden)) return; turn++; pane.hidden = true; at = undefined; put(''); link.removeAttribute('aria-current'); rove(get('nav [role=tree]')) })
  for (const x of others()) away.observe(x, { attributes: true, attributeFilter: ['hidden'] })
  const watch = () => { for (const x of others()) away.observe(x, { attributes: true, attributeFilter: ['hidden'] }) }
  new MutationObserver(watch).observe(main, { childList: true })

  function draw() { if (at?.record) record(); else if (at?.id && port().get(at.id)) one(port().get(at.id)!); else list() }

  // ---- All of them ----
  function list() {
    put(`<div data-dec-head><h1 tabindex="-1">Decisions</h1><button type="button" data-more aria-haspopup="menu" aria-label="More" title="More">${icon('more')}</button></div>
      <label data-dec-find>${icon('search')}<input type="text" aria-label="Find a decision" placeholder="Find one in your own words" autocomplete="off" spellcheck="false" value="${e(query)}"></label>
      <section data-dec-waiting></section><section data-dec-list aria-label="Decisions"></section><section data-dec-past></section>`)
    const field = pane.querySelector('input')!
    field.oninput = () => { query = field.value; port().narrow(query); none() }
    field.onkeydown = ev => { if (ev.key === 'Escape' && query) { ev.preventDefault(); field.value = query = ''; port().narrow(''); none() } }
    port().narrow(query)
    const menu = pane.querySelector<HTMLElement>('[data-more]')!
    menu.onclick = () => { choose(menu, 'More', () => [{ name: port().record.written ? 'See the record you brought in' : 'Bring in a written record', mark: icon('file'), run: () => void show({ record: true }) }]) }
    block = mount(pane.querySelector<HTMLElement>('[data-dec-list]')!, 'db_dec', 'vw_all', { title: 'here', back: () => ({ label: 'Decisions', run: () => void show({}) }), view() {} })
    drafts()
    older()
    none()
  }
  function none() {
    const box = pane.querySelector<HTMLElement>('[data-dec-list]')
    box?.toggleAttribute('data-finding', !!query.trim())
  }
  function drafts() {
    const box = pane.querySelector<HTMLElement>('[data-dec-waiting]'), all = port().drafts()
    if (!box) return
    if (!all.length) { waiting = false; box.replaceChildren(); return }
    box.innerHTML = `<button type="button" data-dec-fold="drafts" aria-expanded="${waiting}">${icon('chev')}<span>${all.length === 1 ? 'A draft waits' : all.length + ' drafts wait'} for your yes</span></button>${waiting ? all.map(x => draftHTML(x, true)).join('') : ''}`
  }
  function older() {
    const box = pane.querySelector<HTMLElement>('[data-dec-past]'), all = port().all().filter(d => d.replacedBy || d.ended)
    if (box) box.innerHTML = all.length ? `<button type="button" data-dec-fold="past" aria-expanded="${past}">${icon('chev')}<span>No longer in force</span><small class="num">${all.length}</small></button>${past ? all.map(d => lineHTML(d, d.replacedBy ? `Replaced by “${e(now(port().get(d.replacedBy)!).words)}”` : `Ended ${day(d.ended!)}`)).join('') : ''}` : ''
  }

  // ---- One of them ----
  const ICON: Record<Follower['kind'], Icon> = { plan: 'review', pull: 'review', rule: 'flag', page: 'page', voyage: 'voyage' }
  const LABEL: Record<Follower['kind'], string> = { plan: 'Step', pull: 'Pull request', rule: 'Rule', page: 'Page', voyage: 'Finished' }
  const would = (f: Follower, m: Mode) => f.done ? 'Stays as it is'
    : f.kind === 'plan' ? m === 'end' ? 'Carries on. First mate picks an answer and tells you' : 'On hold until you approve a new plan'
    : f.kind === 'pull' ? m === 'end' ? 'Carries on' : 'Reviewed again, against the new words'
    : f.kind === 'rule' ? m === 'end' ? 'Still checked, until you end it too' : 'Still checked as it is, until you say yes to its new words'
    : m === 'end' ? 'Says it no longer holds' : m === 'replace' ? 'Says what replaced it' : 'Shows the new words'
  const row = (f: Follower, right: string) => {
    const inside = `${icon(ICON[f.kind])}<span><strong>${e(f.name)}</strong><small>${f.within ? 'Step in ' + e(f.within) : LABEL[f.kind]}</small></span><span data-dec-right>${right}</span>`
    return `<li>${f.page || f.voyage ? `<button type="button" ${f.page ? `data-page-to="${e(f.page)}"` : `data-voyage-to="${e(f.voyage!)}"`}>${inside}</button>` : `<div>${inside}</div>`}</li>`
  }
  // What somebody thinks, and the answers to it. For two that disagree, a wording that keeps both comes first
  // where there is one. Then each stands with what ending the other lets happen, oldest first.
  function sign(d: Decision, s: NonNullable<Decision['sign']>) {
    const other = s.other ? port().get(s.other) : undefined, says = `<p>${e(s.words)}</p><p><small>${e(s.why)}</small></p>`, head = (words: string) => `<p>${stateHTML({ mark: 'pending', tone: 'muted', words })}</p>`
    if (!other) return `<section data-dec-sign aria-label="May not fit">${head('First mate thinks this may no longer fit')}${says}<div><button type="button" data-do="keep">Keep it</button><button type="button" data-do="change">Change it</button><button type="button" data-do="end">It no longer applies</button></div></section>`
    const two = [d, other].sort((a, b) => now(a).at - now(b).at), both = s.both ? `<div data-dec-both><p>One wording keeps both</p><strong>${e(s.both.words)}</strong><button type="button" class="primary" data-do="both">Use these words</button></div>` : '', ends = (x: Decision) => { const lost = x === two[0] ? two[1] : two[0]; return `Ends the other one.${s.allows?.[lost.id] ? ' ' + e(s.allows[lost.id]) : ''}` }
    return `<section data-dec-sign aria-label="May conflict">${head('First mate thinks two of your decisions disagree')}${says}${both}<ul data-dec-two>${two.map(x => { const n = x.followers.filter(f => !f.done).length; return `<li>${x === d ? `<strong>${e(now(x).words)}</strong>` : `<button type="button" data-dec-open="${e(x.id)}"><strong>${e(now(x).words)}</strong></button>`}<small>${day(now(x).at)}, ${e(now(x).where)}. ${n} ${n === 1 ? 'thing uses' : 'things use'} it</small><button type="button" data-holds="${e(x.id)}">Keep only this one</button><small>${ends(x)}</small></li>` }).join('')}</ul><div><button type="button" data-do="keep">They don’t disagree</button><button type="button" data-do="change">Change this one’s words</button></div></section>`
  }
  function one(d: Decision) {
    const r = now(d), first = d.revisions[0], over = d.replacedBy ? port().get(d.replacedBy) : undefined, old = d.replaces ? port().get(d.replaces) : undefined, live = !over && !d.ended, m = mode
    const steps = d.followers.filter(f => !f.done && f.kind === 'plan').length, finished = d.followers.filter(f => f.done).length
    const sum = [m?.is !== 'end' && steps ? `${count(steps, 'plan')} ${steps === 1 ? 'goes' : 'go'} on hold.` : '', finished ? 'Finished work stays as it is.' : ''].filter(Boolean).join(' ')
    const earlier = d.revisions.slice(0, -1).map((x, n) => ({ x, n })).reverse()
    put(`<article data-dec-one="${e(d.id)}"${m ? ` data-mode="${m.is}"` : ''}><button type="button" data-back>${icon('back')}<span>${e(at?.back?.label ?? 'Decisions')}</span></button>
      ${m?.is === 'change' ? `<textarea data-dec-title rows="1" aria-label="Your words" maxlength="4000">${e(m.words)}</textarea>` : `<h1 data-dec-title tabindex="-1"${live ? '' : ' data-over'}>${e(r.words)}</h1>`}
      <p data-dec-asked>${e(d.question)}</p>
      ${m ? '' : `<p data-dec-from>${whose(r.by)}, ${day(r.at)}${r.where ? ', ' : ''}${r.voyage || r.page ? `<button type="button" ${r.page ? `data-page-to="${e(r.page)}"` : `data-voyage-to="${e(r.voyage!)}"`}>${e(r.where)}</button>` : e(r.where)}</p>${d.why ? `<p data-dec-why>${e(d.why)}</p>` : ''}`}
      ${m?.is === 'replace' ? `${m.by ? `<p data-dec-ends>This decision stops counting.${m.allows ? ' ' + e(m.allows) : ''}</p>` : ''}<div data-dec-with><p>${m.by ? 'Work will follow this instead' : 'Which decision takes its place?'}</p>${m.by ? lineHTML(port().get(m.by)!).replace('data-dec-open', 'data-dec-pick data-was') : `<button type="button" data-dec-pick>${icon('search')}<span>Choose a decision</span></button>`}</div>` : ''}
      ${m ? `<div data-dec-does>${m.is === 'replace' && !m.by ? '' : `<button type="button" class="primary" data-do="save">${m.is === 'change' ? 'Save the change' : m.is === 'replace' ? 'End it and follow the other' : 'End this decision'}</button>`}<button type="button" data-do="cancel">Cancel</button>${sum ? `<p>${sum}</p>` : ''}</div>`
      : over ? `<div data-dec-with><p>Replaced by</p>${lineHTML(over)}${undo?.id === d.id ? '<button type="button" data-do="undo">Undo</button>' : ''}</div>` : d.ended ? `<p data-dec-note>You ended this ${day(d.ended)}. ${d.followers.some(f => f.kind === 'rule' && !f.done) ? 'Its rule is still checked until you end that too.' : 'Nothing uses it.'}</p>`
      : `<div data-dec-does>${d.sign ? '' : '<button type="button" data-do="change">Change</button>'}<button type="button" data-do="ask">Ask First mate</button><button type="button" data-do="more" aria-haspopup="menu" aria-label="More" title="More">${icon('more')}</button></div>`}
      ${!m && d.kept && !d.sign ? `<p data-dec-note>${d.kept.with ? `You said this and “${e(now(port().get(d.kept.with)!).words)}” both hold, ${day(d.kept.at)}.` : `You kept this ${day(d.kept.at)}.`} First mate won’t raise it again for the same reason.</p>` : ''}
      ${m && d.followers.length ? `<section data-dec-follows-it><h2>What this touches</h2><ul>${d.followers.filter(f => !f.done).map(f => row(f, would(f, m.is))).join('')}${finished > 3 ? `<li><div>${icon('voyage')}<span><strong>${finished} finished pieces of work</strong></span><span data-dec-right>Stay as they are</span></div></li>` : d.followers.filter(f => f.done).map(f => row(f, would(f, m.is))).join('')}</ul></section>`
        : !m && live ? `<div data-dec-use>${VERSION === 'parts' ? partByPart(d) : VERSION === 'drawing' ? drawing(d) : answerFirst(d, open, d.sign ? sign(d, d.sign) : '')}</div>`
        : d.ended ? `<section data-dec-follows-it><ul>${d.followers.filter(f => f.kind === 'rule').map(f => row(f, `<button type="button" data-end-rule="${e(f.name)}">End this rule too</button>`)).join('')}</ul></section>` : m ? '<p data-dec-note>Nothing uses it yet, so nothing else changes.</p>' : ''}
      ${!m && (earlier.length || old) ? `<section data-dec-before><h2>Before</h2><ol>${earlier.map(({ x, n }) => `<li><p>${e(x.words)}</p><small>${whose(x.by)}, ${day(x.at)} to ${day(d.revisions[n + 1].at)}</small></li>`).join('')}${old ? `<li>${lineHTML(old, `Replaced ${day(first.at)}`)}</li>` : ''}</ol></section>` : ''}
    </article>`)
    const text = pane.querySelector('textarea')
    if (text) {
      const fit = () => { text.style.height = 'auto'; text.style.height = text.scrollHeight + 'px'; mode!.words = text.value }
      text.oninput = fit
      text.onkeydown = ev => { if (ev.isComposing) return; if (ev.key === 'Escape' && text.value === now(d).words) { ev.preventDefault(); return does('cancel', text) } if (ev.key === 'Enter' && (ev.metaKey || !ev.shiftKey)) { ev.preventDefault(); if (ev.metaKey) does('save', text) } }
      fit()
      text.focus({ preventScroll: true })
      text.setSelectionRange(text.value.length, text.value.length)
    }
  }
  function does(what: string, b: HTMLElement) {
    const d = port().get(at!.id!)!
    if (what === 'ask') return decided.ask(d.id, now(d).words)
    if (what === 'more') return void choose(b, 'More', () => [{ name: 'Replace with another', run: () => begin('replace') }, { name: 'End it', run: () => begin('end') }])
    if (what === 'change' || what === 'end') return begin(what)
    if (what === 'keep') { port().keep(d.id); draw() }
    if (what === 'undo') { undo!.run(); undo = undefined; draw(); main.scrollTop = 0 }
    if (what === 'both') { const b = d.sign!.both!; if (b.on !== d.id) at = { id: b.on, back: { label: 'Back', run: (from => () => void show(from))(at!) } }; begin('change'); mode!.words = b.words; mode!.both = true; draw(); main.scrollTop = 0; return }
    if (what === 'cancel') { const was = mode?.is; mode = undefined; draw(); pane.querySelector<HTMLElement>(`[data-do=${was === 'change' ? 'change' : 'more'}]`)?.focus({ preventScroll: true }); return }
    if (what === 'save' && mode) {
      const { is, words, by, both } = mode
      if (is === 'change' && !words.trim()) return
      mode = undefined
      if (is === 'change' && words.trim() !== now(d).words) port().change(d.id, words.trim(), both)
      if (is === 'replace') undo = { id: d.id, run: port().replace(d.id, by!) }
      if (is === 'end') port().end(d.id)
      draw()
    }
    pane.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true })
  }
  function begin(is: Mode) { mode = { is, words: now(port().get(at!.id!)!).words }; draw(); if (is !== 'change') pane.querySelector<HTMLElement>('[data-dec-pick],[data-do=save]')?.focus({ preventScroll: true }) }
  function pick(b: HTMLElement) {
    choose(b, 'Choose a decision', () => port().all().filter(x => x.id !== at!.id && !x.replacedBy && !x.ended).map(x => ({ name: now(x).words, run: () => { mode!.by = x.id; draw(); pane.querySelector<HTMLElement>('[data-do=save]')?.focus({ preventScroll: true }) } })), { find: 'Find a decision' })
  }

  // ---- A record he already has ----
  function record() {
    const r = port().record, left = r.parts.filter(x => !x.saved), found = r.parts.reduce((n, x) => n + x.found.length, 0)
    put(`<article data-dec-record><button type="button" data-back>${icon('back')}<span>Decisions</span></button><h1 tabindex="-1">${e(r.file)}</h1>
      <p>${r.written ? `Written from Decisions, so a change is made there. The file as it was is kept in the project’s history.` : left.length ? `First mate found ${found} decisions here. None counts until you save it.` : 'All of it is in Decisions now. The file hasn’t changed.'}</p>
      ${!left.length && !r.written ? `<div data-dec-does><button type="button" class="primary" data-record="write">Write the file from Decisions</button><p>Then there is one record. Tools that read the file still can.</p></div>` : ''}
      ${r.parts.map(x => { const open = x.saved ? shutParts.has('+' + x.name) : !shutParts.has(x.name), clash = x.found.some(f => f.clash && f.pick === undefined)
        return `<section data-part="${e(x.name)}"><div data-part-head><button type="button" data-dec-fold="${e(x.name)}" aria-expanded="${open}">${icon('chev')}<span>${e(x.name)}</span><small class="num">${x.found.length}</small></button>${x.saved ? `<span data-saved>${icon('done')}Saved</span>` : clash ? '<span data-clash>Two lines disagree. Pick one to save these</span>' : `<button type="button" data-save-part>Save ${x.found.length === 1 ? 'it' : 'all ' + x.found.length}</button>`}</div>
        ${open ? `<ul>${x.found.map(f => f.clash && f.pick === undefined ? `<li data-two><p>These two disagree. Which holds?</p>${[f, f.clash].map((y, n) => `<button type="button" data-pick="${f.line}:${n}"><strong>${e(y.words)}</strong><small>Line ${y.line}</small></button>`).join('')}</li>` : `<li><strong>${e(f.pick === 1 ? f.clash!.words : f.words)}</strong><small>${f.by ? e(f.by) + '’s words' : 'Your words'}, line ${f.pick === 1 ? f.clash!.line : f.line}</small></li>`).join('')}</ul>` : ''}</section>` }).join('')}</article>`)
  }

  decided.go = (id, from_) => {
    const b = from_ as Element
    const from = at?.id && !pane.hidden ? { id: at.id, back: at.back } : undefined, page = b.closest<HTMLElement>('[data-page-editor]'), journey = b.closest('.journey') ?? (root.querySelector('.journey:not([hidden])') && !b.closest('.decisions'))
    const title = page?.querySelector<HTMLTextAreaElement>('[aria-label="Page title"]')?.value, slug = port().voyage()
    void show({ id, back: from ? { label: 'Back', run: () => void show(from) } : page ? { label: title || 'Page', run: () => embeds.open(page.dataset.pageOf || page.dataset.pageEditor || page.dataset.page!) } : journey ? { label: 'Voyage', run: () => embeds.voyage(slug) } : b.closest('section.crew') ? { label: 'First mate', run: () => root.querySelector<HTMLElement>('[data-crew-rail=first-mate]')?.click() } : undefined })
  }

  // ---- Presses ----
  // Wherever a decision is drawn, before the surface it stands on takes the press for its own.
  root.addEventListener('click', ev => {
    const b = (ev.target as Element).closest<HTMLElement>('[data-dec-open],[data-dec-follows],[data-draft-do]')
    if (!b || b.closest('dialog')) return
    ev.stopPropagation()
    const { decOpen, decFollows, draftDo } = b.dataset
    if (decOpen) decided.go(decOpen, b)
    else if (decFollows) followed(b, decFollows)
    else answer(b.closest<HTMLElement>('[data-dec-draft]')!, draftDo!)
  }, true)
  root.addEventListener('click', ev => {
    const b = (ev.target as Element).closest<HTMLElement>('button')
    if (!b) return
    const d = b.dataset
    if (!pane.contains(b)) return
    if ('back' in d) return at?.back ? at.back.run() : void show({})
    if (d.do && b.closest('[data-dec-one]')) return does(d.do, b)
    if ('decPick' in d) return pick(b)
    if (d.holds) { const here = port().get(at!.id!)!, lost = d.holds === here.id ? here.sign!.other! : here.id, allows = here.sign!.allows?.[lost]; if (lost !== here.id) at = { id: lost, back: { label: 'Back', run: (from => () => void show(from))(at!) } }; mode = { is: 'replace', words: '', by: d.holds, allows }; draw(); main.scrollTop = 0; return pane.querySelector<HTMLElement>('[data-do=save]')?.focus({ preventScroll: true }) }
    if (d.endRule) { port().endRule(at!.id!, d.endRule); draw(); return pane.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true }) }
    if (d.askFor) return decided.ask(at!.id!, now(port().get(at!.id!)!).words, d.askFor)
    const again = (find: string) => { const top = main.scrollTop; draw(); main.scrollTop = top; pane.querySelector<HTMLElement>(find)?.focus({ preventScroll: true }) }
    if (d.decMore) { open.has(d.decMore) ? open.delete(d.decMore) : open.add(d.decMore); return again(`[data-dec-more=${d.decMore}]`) }
    if (d.peek) { const key = 'new ' + d.peek, was = open.delete(key); if (!was) open.add(key); return again(was ? `[data-peek="${d.peek}"]` : `[data-settle="${d.peek}"]`) }
    if (d.settle) { port().update(at!.id!, Number(d.settle)); open.delete('new ' + d.settle); open.add('done ' + d.settle); return again(`[data-dec-at="${d.settle}"]`) }
    if ('hold' in d) return void choose(b, 'Who looks at every change', () => ([['inspector', 'Inspector'], ['ux-principal', 'UX Principal']] as const).map(([role, name]) => ({ name, run: () => { port().hold(at!.id!, role); again(`[data-dec-at="${port().get(at!.id!)!.followers.length - 1}"]`) } })))
    if (d.pageTo) return embeds.open(d.pageTo)
    if (d.voyageTo) return embeds.voyage(d.voyageTo)
    const r = port().record
    if (d.record === 'write') { r.write(); return draw() }
    if ('savePart' in d) { const name = b.closest<HTMLElement>('[data-part]')!.dataset.part!; r.save(name); draw(); return pane.querySelector<HTMLElement>('[data-save-part],[data-record]')?.focus() }
    if (d.pick) { const [line, n] = d.pick.split(':').map(Number); r.pick(line, n); draw(); return pane.querySelector<HTMLElement>('[data-save-part]')?.focus() }
    if (d.decFold) {
      if (d.decFold === 'drafts') { waiting = !waiting; drafts() } else if (d.decFold === 'past') { past = !past; older() }
      else { const x = r.parts.find(p => p.name === d.decFold)!, key = (x.saved ? '+' : '') + x.name; shutParts.has(key) ? shutParts.delete(key) : shutParts.add(key); draw() }
      pane.querySelector<HTMLElement>(`[data-dec-fold="${CSS.escape(d.decFold)}"]`)?.focus({ preventScroll: true })
    }
  })
  function answer(box: HTMLElement, what: string) {
    const id = box.dataset.decDraft!, x = port().draft(id)!
    if (what === 'drop') { const back = port().drop(id); return bar.show('Not a decision', [['Undo', back]]) }
    if (what === 'save') { const text = box.querySelector('textarea'), words = text?.value.trim(); if (text && !words) return text.focus(); return void port().confirm(id, words) }
    if (what === 'cancel') { box.outerHTML = draftHTML(x, !!box.closest('.decisions')); return }
    box.querySelector('[data-dec-words]')!.outerHTML = `<textarea rows="2" aria-label="Your words" maxlength="4000">${e(x.words)}</textarea>`
    box.querySelector(':scope > div')!.innerHTML = '<button type="button" class="primary" data-draft-do="save">Save your words</button><button type="button" data-draft-do="cancel">Cancel</button>'
    box.querySelector('textarea')!.focus()
  }
  port().changed(() => { if (pane.hidden) return; if (!at?.id && !at?.record) { drafts(); older() } })
}
decided.find = query => port().find(query).map(x => { const d = port().get(x.id)!; return { id: d.id, words: now(d).words, note: standing(d).words } })
decided.under = item => {
  const u = port().under(item)
  if (!u) return ''
  const x = u.draft ? port().draft(u.draft) : undefined
  return (x ? draftHTML(x) : '') + (u.names?.length ? `<div data-dec-after>${u.names.map(id => lineHTML(port().get(id)!)).join('')}</div>` : '')
}
