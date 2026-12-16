import { placeId, english, type Word } from '../model/words'
import { settings } from './settings'
import type { Preferences } from '../application/preferences'
import { catalog, commands, chord, scale } from '../model/preferences'
import { composerBar, thread, inspect, renderThread } from './turn'
import { board, bindBoard } from './board'
import { assessments, summary, activity } from './detail'
declare const art: Record<string, string>
import type { Session } from '../application/session'
import { attach, referenceName, referenceOrigin } from '../model/ship'
import { button as b, icon as i, portrait, escape as e } from '../design/ui'
import { places, words as w } from './en'

export function mount(root: HTMLElement, app: Session, prefs?: Preferences) {
  const word = (id: Word) => prefs?.word(id) ?? english[id]
  const place = (id: string) => e(word(placeId(id)))
  const { state: s, ship, draft, save } = app
  const turn = app.turn
  const direct = () => !!turn && !s.voyage && ['home', 'conversations'].includes(s.place)
  let composing = false
  let shown: ReturnType<typeof app.proposal> | undefined
  const crew = (id: string) => ship.crew.find((p) => p.id === id)
  const face = (id: string) =>
    '<span data-face="' + e(id) + '">' + portrait(id, crew(id)?.name ?? '?', s.art) + '</span>'
  const find = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!
  const edit = () => find<HTMLTextAreaElement>('textarea')
  const dialog = () => find<HTMLDialogElement>('dialog')
  const resource = (id: string) => ship.pages.find((r) => r.id === id)!
  const symbol = (kind: (typeof ship.pages)[number]['kind']) => i(kind === 'report' ? 'doc' : kind)
  const refs = () =>
    ship.pages
      .map((r) =>
        b(
          'ref:' + r.id,
          symbol(r.kind) + e(r.title) + '<small>' + e(referenceOrigin(r)) + '</small>',
          '',
          'row',
        ),
      )
      .join('')
  const recipient = () => crew(draft().to)
  function composer() {
    const d = draft(),
      p = recipient()
    if (turn && direct()) return composerBar(turn, word)
    if (s.uncertain)
      return `<section class="composer"><textarea aria-label="${w.draft}"></textarea></section>`
    return `<section aria-label="Composer" class="composer">
   <textarea aria-label="${w.draft}" placeholder="Message ${e(p?.name ?? 'the crew')}">${e(d.text)}</textarea>
   <div class="tools">${d.refs.map((id) => b('ref:' + id, symbol(resource(id).kind) + e(referenceName(resource(id))), '', 'chip')).join('')}</div>
   <div class="tools">${b('add', i('plus'), 'Attach reference')}${p ? b('mention', i('at'), 'Mention crew') : ''}
   ${s.place === 'conversations' && p ? b('participants', 'Add crew') : ''}
   <span class="grow"></span>${p ? b('address', 'To ' + face(p.id) + e(p.name) + i('chevd'), w.address + ' · ' + p.name) + (ship.unavailable ? b('scope', i('overview'), 'Inspect scope') : b('scope', i('send'), w.review, 'primary')) : 'No connection'}</div>
   </section>`
  }
  function voyageRow(name: string, compact: boolean) {
    const record = ship.activity?.[name]
    const people = record?.participants.filter((id) => crew(id)) ?? []
    const members = people.map((id) => crew(id)!.name).join(', ')
    const mark = record ? `<span aria-hidden="true" class="signal ${record.state}"></span>` : ''
    const detail = record ? '<small>' + e(record.line) + '</small>' : ''
    const names = members
      ? '<span class="members" aria-hidden="true">' + people.map(face).join('') + '</span>'
      : ''
    return b(
      'voyage:' + name,
      compact
        ? i('voyage') + e(name) + mark
        : mark + '<span>' + e(name) + detail + '</span>' + names,
      [name, record?.line, members].filter(Boolean).join(' · '),
      compact ? (s.voyage === name ? 'nav active' : 'nav') : 'row voyage',
    )
  }
  function participation(id: string) {
    const assigned = ship.voyages.filter((name) => ship.activity?.[name]?.participants.includes(id))
    if (!assigned.length) return ''
    return (
      '<small>' +
      e(assigned.length === 1 ? 'In ' + assigned[0] : 'In ' + assigned.length + ' Voyages') +
      '</small>'
    )
  }
  function rail() {
    const current = (html: string, selected: boolean) =>
      selected ? html.replace('<button', '<button aria-current="page"') : html
    const top = s.voyage
      ? b(
          'return',
          i('back') +
            '<span>' +
            e(ship.name) +
            '<small>' +
            e(word(placeId(s.places[''] || 'home'))) +
            '</small></span>',
          '',
          'nav',
        )
      : Object.entries(places)
          .map(([name, icon]) =>
            current(
              b(
                'go:' + name,
                i(icon) + '<span data-word="' + placeId(name) + '">' + place(name) + '</span>',
                '',
                'nav',
              ),
              s.place === placeId(name),
            ),
          )
          .join('')
    const rows = ship.voyages
      .map((v) => {
        const selected = s.voyage === v
        return (
          current(voyageRow(v, true), selected && s.place === 'home') +
          (selected
            ? ['Conversations', 'Workspace', 'Engine Room']
                .map((name) =>
                  current(
                    b(
                      'go:' + name,
                      name === 'Conversations' ? e(word('conversation')) : place(name),
                      '',
                      'nav sub',
                    ),
                    s.place === placeId(name),
                  ),
                )
                .join('')
            : '')
        )
      })
      .join('')
    return `<nav aria-label="${e(word('ship'))}" data-aria="ship">${top}${rows ? '<h3 data-word="voyages">' + e(word('voyages')) + '</h3>' + rows : ''}
   ${ship.crew.length ? '<h3 class="crew" data-word="crew">' + e(word('crew')) + '</h3>' + ship.crew.map((p) => b('to:' + p.id, face(p.id) + '<span>' + e(p.name) + participation(p.id) + '</span>', '', 'person')).join('') : ''}</nav>`
  }
  const evidence = () =>
    ship.reviews.length
      ? b(
          'evidence',
          i('conversation') +
            '<span>Page references<small>' +
            e(ship.reviews[0].reviewer || ship.reviews[0].author) +
            (!ship.reviews[0].reviewer
              ? ' submitted a correction'
              : ship.reviews[0].held
                ? ' found a missing page'
                : ' reassessed the correction') +
            '</small></span><small>' +
            e(ship.reviews[0].revision) +
            '</small>',
          '',
          'row',
        )
      : ''
  function page() {
    const home = s.place === 'home'
    if (turn && direct() && !home) return thread(turn, word)
    if (s.revoked)
      return '<h1>Access withdrawn</h1><p>Workspace content and drafts are hidden until access is restored.</p>'
    if (s.uncertain)
      return `<h1>${w.unknown}</h1><p>${e(s.hold ?? 'Only your private text is available.')}</p>${composer()}${s.hold ? '' : b('check', 'Check status')}`
    return `<h1>${e(home ? s.voyage || ship.name : word(placeId(s.place)))} <small>${home ? 'Desktop app and Engine' : e(s.voyage || ship.name)}</small></h1>
  ${ship.unavailable ? '<p class="source-note">' + e(ship.unavailable) + '</p>' : ''}
  ${direct() ? '<div id="send-note" role="status"></div>' : ''}
  ${home || s.place === 'conversations' ? composer() : ''}
  ${app.draft().participants.length ? '<small>In conversation · ' + e(app.draft().participants.join(', ')) + '</small>' : ''}
  ${s.place === 'workspace' ? board(app) : ''}
  ${s.place === 'engineRoom' ? '<p>Execution unavailable. No Engine connection.</p>' : ''}
  ${home || s.place === 'conversations' ? activity(app) : ''}
  ${home ? '<h2>Recent</h2>' : ''}
  ${
    s.place === 'pages' || s.place === 'files'
      ? ship.pages
          .filter((p) => p.kind === (s.place === 'pages' ? 'page' : 'file'))
          .map((r) => b('ref:' + r.id, symbol(r.kind) + e(referenceName(r)), '', 'row'))
          .join('')
      : ''
  }
  ${home || ['conversations', 'artifacts'].includes(s.place) ? evidence() : ''}
  ${home ? refs() : ''}
  ${home && !s.voyage && ship.voyages.length ? '<h2>Voyages</h2>' + ship.voyages.map((v) => voyageRow(v, false)).join('') : ''}`
  }
  function focusDraft() {
    const d = draft(),
      t = edit()
    if (t) {
      const { start, end } = d
      t.focus()
      t.setSelectionRange(start, end, d.direction)
      save()
    }
  }
  function chooseRecipient() {
    const trigger = find<HTMLButtonElement>('[data-do=address]')
    const box = find<HTMLDialogElement>('.chooser')
    const d = draft()
    const account = app.account()
    box.innerHTML =
      ship.crew
        .map((p) => {
          const route = p.id === d.to ? account : p.account
          const difference = route === account ? '' : '<small>' + e(route) + '</small>'
          return b(
            'to:' + p.id,
            face(p.id) + '<span>' + e(p.name) + '</span>' + difference,
            p.name + ' · ' + route,
            'choice',
          ).replace('<button', '<button aria-pressed="' + (p.id === d.to) + '"')
        })
        .join('') +
      '<small class="connection">' +
      e(recipient()!.name) +
      ' · ' +
      e(account) +
      '</small>'
    const options = [...box.querySelectorAll('button')]
    const position = () => {
      const rect = trigger.getBoundingClientRect()
      const host = root.getBoundingClientRect()
      const bottom = Math.min(rect.bottom + 10, host.bottom - 100)
      box.style.top = bottom + 'px'
      box.style.left =
        Math.max(8, Math.min(rect.right - box.offsetWidth, host.right - box.offsetWidth - 8)) + 'px'
      box.style.maxHeight = Math.max(80, host.bottom - bottom - 8) + 'px'
    }
    trigger.setAttribute('aria-expanded', 'true')
    box.showModal()
    const main = find('main')
    const room = root.getBoundingClientRect().bottom - trigger.getBoundingClientRect().bottom
    if (room < 260)
      main.scrollTop += Math.min(
        260 - room,
        Math.max(0, edit().getBoundingClientRect().top - main.getBoundingClientRect().top - 6),
      )
    position()
    const observer = new ResizeObserver(position)
    observer.observe(root)
    observer.observe(trigger)
    observer.observe(find('.composer'))
    box.addEventListener(
      'close',
      () => {
        observer.disconnect()
        if (!box.open) trigger.setAttribute('aria-expanded', 'false')
      },
      { once: true },
    )
    box.onclick = (ev) => {
      if (ev.target === box) box.close()
    }
    box.onkeydown = (ev) => {
      const index = options.indexOf(ev.target as HTMLButtonElement)
      const columns = options.filter((el) => el.offsetTop === options[0].offsetTop).length
      const offsets: Record<string, number> = {
        ArrowRight: 1,
        ArrowLeft: -1,
        ArrowDown: columns,
        ArrowUp: -columns,
        Home: -index,
        End: options.length - index - 1,
      }
      if (ev.key in offsets) {
        ev.preventDefault()
        options[(index + offsets[ev.key] + options.length) % options.length].focus()
      }
    }
    options.find((o) => o.getAttribute('aria-pressed') === 'true')?.focus()
  }
  function show(title: string, body: string) {
    const box = dialog()
    box.innerHTML = `<div class="tools"><h2 class="grow" id="title">${e(title)}</h2>${b('close', i('close'), word('close'))}</div>${body}${edit() ? b('back', e(word('back')), '', 'return') : ''}`
    if (!box.open) box.showModal()
    box.querySelector('button')!.focus()
  }
  function grow() {
    const t = edit()
    if (!t) return
    const scroll = t.scrollTop
    t.style.height = 'auto'
    t.style.height = t.scrollHeight + 'px'
    t.scrollTop = scroll
  }

  function refreshBar() {
    if (!turn || !direct() || !edit()) return
    const note = find('#send-note')
    const text =
      s.place === 'conversations' && turn.historyNotice()
        ? ''
        : turn.problem() || (!turn.attended && turn.active() && draft().text ? word('wait') : '')
    note.classList.toggle('draft-hint', !turn.problem())
    if (note.textContent !== text) note.textContent = text
    find<HTMLButtonElement>('[data-do=send-turn]').disabled = !turn.canSend()
    find<HTMLButtonElement>('[data-do=scope-turn]').disabled = !turn.canInspect()
    const disabled = turn.hidden() && turn.state.revising
    const t = edit()
    if (turn.state.hold === 'access' && !turn.state.revising && t.value !== draft().text) {
      t.value = draft().text
      t.setSelectionRange(draft().start, draft().end, draft().direction)
      grow()
    }
    if (disabled) {
      t.value = ''
      t.readOnly = true
    } else if (t.readOnly) {
      t.readOnly = false
      t.value = draft().text
      t.setSelectionRange(draft().start, draft().end, draft().direction)
      grow()
    }
    const alt = find('.alternate')
    if (alt) {
      alt.hidden = !turn.state.alternate || turn.hidden()
      find('[data-do=swap-turn]').dataset.rename = turn.state.revising ? 'swap' : 'restore'
      find('[data-do=swap-turn]').textContent = turn.state.revising ? word('swap') : word('restore')
      find('[data-do=discard-turn]').hidden = !!turn.state.revising
    }
  }
  let lastMarkup = ''
  function refresh(force = false) {
    if (!turn || !direct()) return
    refreshBar()
    const box = dialog()
    if (box.dataset.sharing && (turn.hidden() || turn.problem())) {
      box.close()
      box.replaceChildren()
    }
    lastMarkup = renderThread(root, turn, word, prefs, save, lastMarkup, force)
  }
  turn?.listen(() => refresh())
  const panel = prefs ? settings(root, prefs, ship.profile, focusDraft) : undefined
  function apply() {
    if (!prefs) return
    s.theme = String(prefs.get('theme'))
    s.zoom = Number(prefs.get('scale'))
    s.art = Boolean(prefs.get('art'))
    root.dataset.theme = s.theme
    root.style.setProperty('--scale', String(s.zoom / scale.initial))
    const logo = root.querySelector<HTMLImageElement>('header img')
    if (logo)
      logo.src = art[s.theme === 'midnight' ? 'art/emblem-dark.svg' : 'art/emblem-light.svg']
    for (const el of root.querySelectorAll<HTMLElement>('[data-face]')) {
      const id = el.dataset.face!
      el.innerHTML = portrait(id, crew(id)?.name ?? '?', s.art)
    }
    panel?.apply()
    if (edit()) grow()
  }
  prefs?.listen(apply)
  function render() {
    root.querySelector<HTMLDialogElement>('.chooser[open]')?.close()
    composing = false
    lastMarkup = ''
    root.dataset.theme = s.theme
    root.style.setProperty('--scale', String(s.zoom / scale.initial))
    root.innerHTML = `<header>${b('menu', i('grip'), word('navigation'), 'mobile')}<img width="22" alt="" src="${art[s.theme === 'midnight' ? 'art/emblem-dark.svg' : 'art/emblem-light.svg']}">${b('settings', e(ship.name) + i('chevd'), prefs ? word('settings') : 'Ship settings', 'ship')}<span class="grow"></span>${b('search', i('search') + '<span data-word="search">' + e(word('search')) + '</span> <small data-hint="search">⌘' + e(String(prefs?.get('search') ?? catalog.search.initial)) + '</small>', '', 'search')}</header>
  <div class="shell">${s.uncertain ? '' : rail()}<main tabindex="-1"><div class="page">${page()}</div></main></div>
  <dialog aria-labelledby="title"></dialog><dialog class="chooser" aria-label="Address to"></dialog><dialog class="source-detail" aria-labelledby="source-title"></dialog>${panel ? '<dialog class="prefs" aria-labelledby="pref-title"></dialog><div class="tools" data-rename-hint hidden><span></span><button type="button" data-done></button></div>' : ''}`
    if (s.uncertain) find('header').remove()
    bindBoard(root, app, render)
    const main = find('main')
    const place = JSON.stringify([s.voyage, s.place])

    main.onscroll = () => {
      if (s.uncertain || !main.isConnected) return
      s.scroll[place] = main.scrollTop
      save()
    }
    const t = edit()
    if (t) {
      const d = draft()
      t.value = turn && direct() && turn.hidden() && turn.state.revising ? '' : d.text
      const trigger = find('[data-do=address]')
      trigger?.setAttribute('aria-haspopup', 'dialog')
      trigger?.setAttribute('aria-expanded', 'false')
      t.setSelectionRange(d.start, d.end, d.direction)
      grow()
      const scope = app.scope()
      t.scrollTop = s.editorScroll?.[scope] ?? 0
      t.onscroll = () => {
        if (t.isConnected) {
          ;(s.editorScroll ??= {})[scope] = t.scrollTop
          save()
        }
      }
      t.addEventListener('input', grow)
      const measure = new ResizeObserver(() => {
        if (t.isConnected) {
          grow()
          reveal()
        } else measure.disconnect()
      })
      measure.observe(t)
      t.onfocus = () => {
        s.selection = true
        save()
      }
      const record = () => {
        if (!t.isConnected) return
        if (t.readOnly) return
        if (direct() && turn && d.text !== t.value) {
          turn.state.revision++
          turn.edit()
        }
        d.text = t.value
        d.start = t.selectionStart
        d.end = t.selectionEnd
        d.direction = t.selectionDirection
        if (direct()) refreshBar()
        save()
      }
      if (direct()) {
        t.onkeydown = (ev) => {
          if (
            ev.key === 'Enter' &&
            !ev.shiftKey &&
            !ev.isComposing &&
            ev.keyCode !== 229 &&
            !composing
          ) {
            ev.preventDefault()
            if (!ev.repeat) act('send-turn')
          }
        }
        t.addEventListener('compositionstart', () => {
          composing = true
        })
        t.addEventListener('compositionend', () => {
          composing = false
        })
      }
      for (const ev of ['input', 'select', 'keyup', 'blur', 'pointerup'])
        t.addEventListener(ev, record)
    }
    if (turn && direct()) {
      refresh()
      const list = find('.thread')
      if (list) {
        list.scrollTop = turn.state.scroll ?? list.scrollHeight
        list.onscroll = () => {
          if (!list.isConnected || turn.hidden()) return
          turn.state.scroll = list.scrollTop
          if (list.scrollHeight - list.clientHeight - list.scrollTop < 6)
            find('.jump').hidden = true
          save()
        }
      }
    }
    panel?.attach()
    apply()
    if (!s.uncertain) main.scrollTop = s.scroll[place] ?? 0
    save()
  }
  function act(action: string) {
    const [op, ...parts] = action.split(':'),
      id = parts.join(':'),
      d = draft()
    if (turn && direct() && op.endsWith('-turn')) {
      if (op === 'scope-turn') {
        if (!turn.canInspect()) return
        show(word('scope'), inspect(turn, d.text))
        const box = dialog()
        box.dataset.sharing = 'yes'
        box.onclose = () => {
          delete box.dataset.sharing
          box.replaceChildren()
          box.onclose = null
          if (box.isConnected) focusDraft()
        }
        return
      }
      if (op === 'jump-turn') {
        const list = find('.thread')
        list.scrollTop = list.scrollHeight
        find('.jump').hidden = true
        list.focus()
        return
      }
      if (op === 'stop-turn') {
        turn.stop()
        refresh()
        return
      }
      if (op === 'discard-turn') {
        turn.discard()
        refresh()
        focusDraft()
        return
      }
      if (composing) return
      const changed = op === 'send-turn' ? turn.send() : turn.revise(op === 'swap-turn')
      if (changed) {
        edit().value = d.text
        if (s.place === 'home' && op === 'send-turn') {
          app.navigate('Conversations')
          render()
        }
        const t = edit()
        t.value = d.text
        grow()
        focusDraft()
      }
      refresh(changed)
      return
    }
    if (turn && !s.voyage && op === 'to') {
      show(word('crew'), '<p>Direct messages to crew aren’t available in this example.</p>')
      return
    }
    if (turn && !s.voyage && op === 'ref') {
      const r = resource(id)
      return show(
        referenceName(r),
        '<p>' + e(r.body) + '</p><small>References stay outside this conversation.</small>',
      )
    }
    if (op === 'check') {
      app.check()
      render()
      resume()
      return
    }
    if (s.uncertain && op !== 'theme') return
    if (op === 'undo') {
      app.arrange()
      render()
      find('[data-do=undo]').focus()
      return
    }
    if (op === 'move' || op === 'size') return
    if (op === 'stop') {
      app.stop(Number(id))
      render()
      find('main').focus()
      return
    }
    if (op === 'copy' || op === 'hide') {
      const l = app.layout(),
        key = 'view-' + (l.serial + 1)
      app.arrange(
        op === 'hide'
          ? { ...l, order: l.order.filter((x) => x !== id) }
          : {
              ...l,
              serial: l.serial + 1,
              materials: { ...l.materials, [key]: l.materials[id] },
              order: [...l.order, key],
            },
      )
      render()
      find('[data-do=undo]').focus()
      return
    }
    if (op === 'close') return dialog().close()
    if (op === 'menu') {
      const nav = find('nav')
      if (nav.classList.toggle('open')) find('nav [aria-current]').focus()
      return
    }
    if (prefs && (op === 'theme' || op === 'art')) {
      void panel?.update({
        scope: 'application',
        id: op,
        value: op === 'art' ? !s.art : s.theme === 'midnight' ? 'fieldnotes' : 'midnight',
      })
      return
    }
    if (prefs && (op === 'larger' || op === 'smaller' || op === 'normal')) {
      void panel?.update({
        scope: 'device',
        id: 'scale',
        value:
          op === 'normal'
            ? scale.initial
            : Math.max(
                scale.min,
                Math.min(scale.max, s.zoom + (op === 'larger' ? scale.step : -scale.step)),
              ),
      })
      return
    }
    if (op === 'larger' || op === 'smaller' || op === 'normal') {
      s.zoom =
        op === 'normal'
          ? scale.initial
          : Math.max(
              scale.min,
              Math.min(scale.max, s.zoom + (op === 'larger' ? scale.step : -scale.step)),
            )
      root.style.setProperty('--scale', String(s.zoom / scale.initial))
      grow()
      save()
      return
    }
    if (op === 'settings' && panel) return panel.open()
    if (op === 'settings')
      return show(
        ship.name,
        `<p>Profile · ${e(ship.profile)}</p>${b('larger', 'Larger text')}${b('smaller', 'Smaller text')}${b('normal', 'Reset text size')}${b('theme', 'Switch to ' + (s.theme === 'midnight' ? 'Fieldnotes' : 'Midnight'))}${b('art', s.art ? 'Use initials' : 'Use Expedition crew')}`,
      )
    if (op === 'search') {
      show(
        word('quick'),
        '<input type="search" aria-label="' +
          e(word('find')) +
          '" placeholder="' +
          e(word('find')) +
          '">' +
          (s.voyage ? ['Home', 'Conversations', 'Workspace', 'Engine Room'] : Object.keys(places))
            .map((n) => b('go:' + n, place(n), '', 'row'))
            .join('') +
          ship.voyages.map((v) => b('voyage:' + v, e(v), '', 'row')).join('') +
          refs(),
      )
      const input = find<HTMLInputElement>('dialog input')
      input.oninput = () => {
        for (const item of dialog().querySelectorAll<HTMLElement>('.row'))
          item.hidden = !item.innerText.toLowerCase().includes(input.value.toLowerCase())
      }
      input.focus()
      return
    }
    if (op === 'evidence') return show('Page references', assessments(app))
    if (op === 'participants')
      return show(
        'Add to conversation',
        ship.crew.map((p) => b('invite:' + p.id, e(p.name), '', 'row')).join(''),
      )
    if (op === 'invite' && !d.participants.includes(id)) d.participants.push(id)
    if (op === 'address') return chooseRecipient()
    if (op === 'mention')
      return show(
        'Mention',
        ship.crew
          .map((p) =>
            b(
              'insert:' + p.id,
              face(p.id) + '<span>' + e(p.name) + '<small>' + e(p.account) + '</small></span>',
              '',
              'row',
            ),
          )
          .join(''),
      )
    if (op === 'add') return show('Attach a reference', refs())
    if (op === 'proof') {
      const ref = ship.reviews[Number(parts[0])].basis?.pages.find(
        (p) => p.id === parts.slice(1).join(':'),
      )
      if (!ref) return
      const child = find<HTMLDialogElement>('.source-detail')
      child.innerHTML = `<div class="tools"><h2 class="grow" id="source-title">${e(referenceName(ref))}</h2>${b('up', i('close'), 'Back to evidence')}</div><small>Revision ${e(ref.revision)}</small><p>${e(ref.body)}</p>${edit() ? b('back', e(word('back')), '', 'return') : ''}`
      child.onclose = () => {
        if (!child.open) child.replaceChildren()
      }
      child.showModal()
      return
    }
    if (op === 'up') return find<HTMLDialogElement>('.source-detail').close()
    if (op === 'ref') {
      const r = resource(id)
      return show(
        referenceName(r),
        `<small>${r.kind === 'report' ? '' : 'Revision '}${e(r.revision)}</small><p>${e(r.body)}</p>${b('attach:' + id, d.refs.includes(id) ? 'Discuss in draft' : 'Attach to draft', (d.refs.includes(id) ? 'Discuss in draft' : 'Attach to draft') + ' · ' + referenceName(r), 'primary')}${d.refs.includes(id) ? b('remove:' + id, 'Remove reference · ' + e(referenceOrigin(r)), 'Remove reference · ' + referenceName(r)) : ''}`,
      )
    }
    if (op === 'scope') {
      shown = app.proposal()
      return show(w.scope, summary(app, shown))
    }
    if (op === 'route')
      return show(
        'Choose for this request',
        ship.accounts.map((a) => b('account:' + a, e(a), '', 'row')).join('') ||
          'No account available.',
      )
    if (op === 'account') {
      s.route[app.scope()] = id
      save()
      shown = app.proposal()
      return show(w.scope, summary(app, shown))
    }
    if (op === 'submit') {
      if (!shown || !app.submit(shown))
        return show('Scope changed', 'Review the current draft again.')
      shown = undefined
    }
    if (op === 'theme') s.theme = s.theme === 'midnight' ? 'fieldnotes' : 'midnight'
    if (op === 'art') s.art = !s.art
    if (op === 'go') app.navigate(id)
    if (op === 'voyage' || op === 'return') app.navigate('', id || '')
    if (op === 'to' && d.to !== id) {
      d.to = id
      delete s.route[app.scope()]
    }
    if (op === 'insert') {
      d.text = d.text.slice(0, d.start) + '@' + crew(id)!.name + ' ' + d.text.slice(d.end)
      d.end = d.start += crew(id)!.name.length + 2
    }
    if (op === 'attach') attach(d, id)
    if (op === 'remove') d.refs = d.refs.filter((x) => x !== id)
    if (!['go', 'voyage', 'return', 'theme', 'art'].includes(op) && !edit()) s.place = 'home'
    render()
    if (op === 'return') {
      if (find('.mobile').offsetWidth) find('nav').classList.add('open')
      find('nav [aria-current]').focus()
    } else if (['go', 'voyage'].includes(op)) find('main').focus()
    else focusDraft()
  }
  root.onclick = (ev) => {
    const key = (ev.target as Element).closest('button')?.dataset.do
    if (key) act(key)
  }
  root.onkeydown = (ev) => {
    if (ev.isComposing || composing || ev.keyCode === 229) return
    if (prefs && (ev.metaKey || ev.ctrlKey)) {
      if (ev.altKey || ev.repeat || root.querySelector('dialog[open]')) return
      const command = commands.find((id) => prefs.get(id) === chord(ev.key))
      if (command) {
        ev.preventDefault()
        act(command)
      }
      return
    }
    if ((ev.metaKey || ev.ctrlKey) && ['+', '=', '-', '0'].includes(ev.key)) {
      ev.preventDefault()
      act(ev.key === '0' ? 'normal' : ev.key === '-' ? 'smaller' : 'larger')
    }
    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault()
      if (!root.querySelector('dialog[open]')) act('search')
    }
    if (
      ev.key === 'Escape' &&
      !root.querySelector('dialog[open]') &&
      find('nav')?.classList.contains('open')
    ) {
      find('nav').classList.remove('open')
      find('.mobile').focus()
    }
  }
  root.addEventListener('focusin', (ev) => {
    const el = ev.target as HTMLElement
    if (s.uncertain || el.closest('dialog')) return
    s.resumeFocus = {
      key: el.dataset.do ?? el.tagName,
      rail: !!el.closest('nav'),
      chip: el.classList.contains('chip'),
      block: el.closest<HTMLElement>('[data-block]')?.dataset.block,
    }
    save()
  })
  // Preserve manual editor scroll. Keep a keyboard reading anchor visible after reflow.
  function reveal() {
    const active = root.querySelector('main button:focus')
    if (active instanceof HTMLButtonElement && find('main').contains(active))
      active.scrollIntoView({ block: 'nearest' })
  }
  new ResizeObserver(reveal).observe(root)
  function resume() {
    if (!s.uncertain && s.resumeFocus) {
      const { key, rail, chip, block } = s.resumeFocus
      const target =
        key === 'MAIN'
          ? find('main')
          : key === 'TEXTAREA'
            ? edit()
            : [...root.querySelectorAll<HTMLElement>('[data-do]')].find(
                (el) =>
                  el.dataset.do === key &&
                  !!el.closest('nav') === rail &&
                  el.classList.contains('chip') === chip &&
                  el.closest<HTMLElement>('[data-block]')?.dataset.block === block &&
                  !el.closest('dialog'),
              )
      if (target && target.offsetWidth) {
        target.focus({ preventScroll: true })
        reveal()
        return
      }
    }
    if (edit() && s.selection) focusDraft()
    else find('main').focus({ preventScroll: true })
  }
  render()
  return { render, act, focusDraft, resume }
}
