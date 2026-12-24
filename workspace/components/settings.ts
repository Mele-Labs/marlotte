import type { Preferences } from '../application/preferences'
import {
  catalog,
  ids,
  operations,
  commands,
  type Id,
  type Edit,
  type Scope,
  type Scalar,
  type Definition,
} from '../model/preferences'
import { english, type Word } from '../model/words'
import { escape as e, icon, emblem, portrait } from '../design/ui'

const actions: Record<string, Word> = {
  'send-turn': 'send',
  'stop-turn': 'stop',
  'scope-turn': 'scope',
  'jump-turn': 'jump',
  'revise-turn': 'revise',
  'discard-turn': 'discard',
  search: 'search',
  menu: 'navigation',
  settings: 'settings',
}
const groups = ['appearance', 'labels', 'motion', 'keys', 'behavior'] as const
// The words the desktop shows, and those it shows only with a crew. Labels lists no others,
// so every rename there changes something on screen. first-open-press.cjs holds both lists.
const shown: readonly Word[] = [
  'home', 'conversations', 'settings', 'message', 'appearance', 'labels', 'motion', 'keys', 'art', 'scale', 'focus',
  'reduce', 'feedback', 'press', 'answer', 'identity', 'underway', 'atwork', 'sending', 'loading', 'open', 'larger', 'smaller', 'normal', 'midnight', 'fieldnotes', 'portraits',
  'initials', 'standard', 'strong', 'system', 'on', 'off', 'application', 'device', 'factory', 'reset', 'inherited', 'effective',
  'save', 'cancel', 'rename', 'previous', 'filter', 'scopeName', 'profile', 'saved', 'none', 'label', 'renameHint', 'done', 'pin',
  'shadow', 'after', 'live', 'editLabel',
]
const withCrew: readonly Word[] = [
  'title', 'scope', 'send', 'behavior', 'evidence', 'next',
]
export function settings(root: HTMLElement, p: Preferences, profile: string, draft: () => void) {
  const w = p.word,
    text = (id: Word) => e(w(id))
  const box = () => root.querySelector<HTMLDialogElement>('dialog.prefs')!
  let target: HTMLElement | undefined,
    restoreSelection: (() => void) | undefined,
    fromPanel = false,
    editing: Id | undefined,
    base = 0,
    renaming = false,
    query = '',
    pending = false
  const desktop = root.classList.contains('development')
  let section: typeof groups[number] = 'appearance'
  let crewed = true
  const offered = () => groups.filter(id => crewed || id !== 'behavior')
  const listed = (id: Id) => !desktop || catalog[id].section !== 'labels' ||
    shown.includes(catalog[id].label) || (crewed && withCrew.includes(catalog[id].label))
  const symbols = ['palette', 'doc', 'overview', 'workspace', 'conversation'] as const
  function samples() {
    return '<div class="samples">' + (['midnight', 'fieldnotes'] as const).map(mode =>
      `<button data-mode="${mode}" aria-pressed="${p.get('theme') === mode}" data-theme="${mode}">
        <span class="sample"><span>${emblem(mode)}<i></i><i></i><i></i><i></i></span>
        <span><b>${text('conversations')}</b><span class="example">${portrait('surveyor','S',!!p.get('art'))}${text('message')}</span><i></i></span></span>
        <span>${text(mode)}${p.get('theme') === mode ? icon('check') : ''}</span></button>`,
    ).join('') + '</div>'
  }
  const active = new Set<string>(['appearance'])
  const scopes = new Map<Id, Scope>()
  function scope(id: Id) {
    return scopes.get(id) ?? catalog[id].allowed.at(-1)!
  }
  function option(d: Definition, v: Scalar) {
    if (d.kind === 'choice') return w(d.options.find(([x]) => x === v)![1])
    if (d.kind === 'scale') return String(v) + '%'
    return d.kind === 'binding' ? '⌘' + v : String(v)
  }
  const button = (action: string, label: Word, id?: Id, disabled = false) =>
    `<button type="button" data-cfg="${action}" ${id ? 'data-id="' + id + '" aria-label="' + text(label) + ' · ' + e(english[catalog[id].label]) + '"' : ''} ${disabled ? 'disabled' : ''}>${text(label)}</button>`
  function row(id: Id) {
    const d = catalog[id],
      s = scope(id),
      state = operations.inspect(p.profile(), id, s)
    const name = d.kind === 'text' ? english[d.label] : w(d.label)
    const values: Scalar[] =
      d.kind === 'choice'
        ? d.options.map(([v]) => v)
        : d.kind === 'binding'
          ? [...d.chords]
          : d.kind === 'scale'
            ? Array.from({ length: (d.max - d.min) / d.step + 1 }, (_, i) => d.min + i * d.step)
            : []
    const editor =
      d.kind === 'text'
        ? button('word', 'editLabel', id)
        : `<select aria-label="${e(name)}" data-control="${id}">${values.map((v, i) => `<option value="${i}" ${v === state.selected ? 'selected' : ''}>${e(option(d, v))}</option>`).join('')}</select>`
    const after =
      s === 'application' && state.source === 'device' ? state.effective : state.inherited
    const source = state.explicit === undefined ? text(s) + ' · ' + text(state.source) :
      text(s) + (state.source !== s ? ' · ' + text('effective') + ' ' + text(state.source) : '')
    const field = desktop ? id === 'theme' ? samples() :
      `<div class="pref-line"><strong>${e(name)}</strong>${editor}</div>` :
      `<div class="pref-line"><strong>${e(name)}<small>${text(s)}</small></strong>${editor}</div>`
    return `<div class="pref" data-row="${id}">
    ${field}
    <details data-info="${id}" ${active.has(id) ? 'open' : ''}>
    <summary>${desktop ? source : text('effective') + ' · ' + e(option(d, state.effective)) + ' · ' + text(state.source)}</summary>
    ${desktop && s !== state.source ? '<p>' + text('effective') + ' · ' + e(option(d, state.effective)) + ' · ' + text(state.source) + '</p>' : ''}
    <div class="pref-line">${text('scopeName')} ${d.allowed.length > 1 ? `<select data-layer="${id}" aria-label="${text('scopeName')} · ${e(name)}">${d.allowed.map((x) => `<option value="${x}" ${x === s ? 'selected' : ''}>${text(x)}</option>`).join('')}</select>` : text(s)}</div>
    ${s === 'application' && state.source === 'device' ? '<p>' + text('shadow') + '</p>' : ''}
    <p>${text('inherited')} · ${e(option(d, state.inherited))}<br>${text('factory')} · ${e(option(d, d.initial))}<br>${text('after')} · ${e(option(d, after))}</p>
    <small>${text(id === 'evidence' ? 'next' : 'live')}${desktop ? '' : ' · ' + text('revision') + ' ' + p.profile().revision}</small>
    <div class="tools">${button('reset', 'reset', id, state.explicit === undefined)}${button('pin', 'pin', id, state.explicit === d.initial)}</div></details></div>`
  }
  function list() {
    const needle = query.trim().toLocaleLowerCase()
    const rows = offered()
      .map((group) => {
        const found = ids.filter(
          (id) =>
            catalog[id].section === group && listed(id) &&
            (!needle ||
              [english[catalog[id].label], w(catalog[id].label), w(group)].some((name) =>
                name.toLocaleLowerCase().includes(needle),
              )),
        )
        if (desktop) {
          if ((!needle && section !== group) || !found.length) return ''
          return '<section data-group="' + group + '"><h2>' + text(group) + '</h2>' +
            (group === 'labels' ? button('pick', 'rename') : '') + found.map(row).join('') + '</section>'
        }
        return found.length
          ? `<details data-group="${group}" ${needle || active.has(group) ? 'open' : ''}><summary>${text(group)}</summary>
        ${group === 'labels' ? button('pick', 'rename') : ''}${found.map(row).join('')}</details>`
          : ''
      })
      .join('')
    return rows || '<p>' + text('none') + '</p>'
  }
  function draw(focus = '', notice = '') {
    const el = box(),
      top = el.scrollTop
    const head = `<div class="pref-line"><h2 id="pref-title">${text(editing ? 'editLabel' : 'settings')}</h2>
    <button data-cfg="close" aria-label="${text('close')}">${icon('close')}</button></div>`
    const content = desktop && !editing ? '' : editing
      ? `<p>${e(english[catalog[editing].label])}</p><p data-current>${text('previous')} · ${e(String(p.get(editing)))}</p>
      <label>${text('label')}<input data-alias maxlength="120" value="${e(String(p.get(editing)))}"></label>
      <div class="tools">${button('cancel', 'cancel')}<button class="primary" data-cfg="save">${text('save')}</button></div>`
      : `<small>${text('profile')} · ${e(profile)}</small><input type="search" data-filter aria-label="${text('filter')}" placeholder="${text('filter')}">
      <div data-list>${list()}</div>
      ${button('back', 'back')}`
    if (desktop && !editing) {
      const previous = el.querySelector('[data-list]')?.scrollTop ?? 0
      el.innerHTML = `<aside><h2 id="pref-title">${text('settings')}</h2>
        <input type="search" data-filter aria-label="${text('filter')}" placeholder="${text('filter')}">
        ${offered().map(id => `<button data-section="${id}" ${id === section && !query ? 'aria-current="true"' : ''}>${icon(symbols[groups.indexOf(id)])}<span>${text(id)}</span></button>`).join('')}
        <small>${text('profile')} · ${text('application')}</small></aside>
        <div data-list>${list()}</div>
        <button data-cfg="close" aria-label="${text('close')}">${icon('close')}</button>
        <div role="status"></div>`
      el.querySelector('[data-list]')!.scrollTop = previous
    } else el.innerHTML = head + '<div role="status"></div>' + content
    el.querySelector('[role=status]')!.textContent = notice || (p.problem() ? w(p.problem()!) : '')
    const filter = el.querySelector<HTMLInputElement>('[data-filter]')
    if (filter) {
      filter.value = query
      filter.disabled = !!p.problem()
    }
    if (p.problem()) {
      for (const control of el.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(
        '[data-mode], [data-control], [data-cfg=word], [data-cfg=pick], [data-cfg=pin], [data-cfg=reset], [data-cfg=save]',
      ))
        control.disabled = true
    }
    el.scrollTop = top
    if (el.open)
      (el.querySelector<HTMLElement>(focus || 'button') ?? el.querySelector('button'))?.focus({
        preventScroll: true,
      })
  }
  function remember() {
    if (editing) return
    active.clear()
    if (desktop) active.add(section)
    for (const detail of box().querySelectorAll<HTMLElement>('details[open]')) {
      const key = detail.dataset.info ?? detail.dataset.group
      if (key) active.add(key)
    }
  }
  function pick(value: boolean) {
    renaming = value
    root.toggleAttribute('data-renaming', value)
    const hint = root.querySelector<HTMLElement>('[data-rename-hint]')!
    hint.hidden = !value
    hint.querySelector('span')!.textContent = w('rename') + ' · ' + w('renameHint')
    hint.querySelector('button')!.textContent = w('done')
  }
  function forgetSelection() {
    restoreSelection = undefined
  }
  function open(id?: Word, from?: HTMLElement) {
    if (pending) return
    if (p.problem()) id = undefined
    target = from ?? root.querySelector<HTMLElement>('[data-do=settings]')!
    fromPanel = !id
    forgetSelection()
    if (target instanceof HTMLTextAreaElement) {
      const editor = target
      const { value, selectionStart, selectionEnd, selectionDirection, scrollTop, scrollLeft } = editor
      restoreSelection = () => {
        if (editor.value !== value) return
        editor.setSelectionRange(selectionStart, selectionEnd, selectionDirection)
        editor.scrollTop = scrollTop
        editor.scrollLeft = scrollLeft
      }
    }
    pick(false)
    editing = id ? (('word.' + id) as Id) : undefined
    base = p.profile().revision
    query = ''
    draw()
    box().showModal()
    box().querySelector<HTMLInputElement>('[data-alias]')?.select()
  }
  function focusControl(control?: HTMLElement | null) {
    if (
      !control || !root.contains(control) || control.closest('[inert]') ||
      control.matches(':disabled') || !control.checkVisibility({ visibilityProperty: true }) ||
      (control.tabIndex < 0 && !control.hasAttribute('tabindex') && !control.isContentEditable)
    ) return false
    control.focus({ preventScroll: true })
    return true
  }
  function close() {
    box().close()
    if (focusControl(target)) restoreSelection?.()
    else if (!focusControl(root.querySelector<HTMLElement>('[data-do=settings]'))) draft()
    forgetSelection()
    editing = undefined
  }
  function cancel() {
    if (editing && (active.has('labels') || query) && fromPanel) {
      const id = editing
      editing = undefined
      draw('[data-cfg=word][data-id="' + id + '"]')
    } else close()
  }
  async function update(edit: Edit, focus = '', version = p.profile().revision) {
    if (pending) return
    pending = true
    box().inert = true
    const issue = await p.commit(edit, version)
    pending = false
    box().inert = false
    if (!box().open) {
      if (issue) open()
      else return
    }
    let message = issue ? w(issue) : w('saved')
    if (issue === 'invalid' && catalog[edit.id].kind === 'binding') {
      const other = commands.find((id) => p.get(id) === edit.value && id !== edit.id)
      if (other) message = w('conflict') + ' · ' + w(catalog[other].label)
    }
    if (editing) {
      if (!issue) {
        cancel()
        return
      }
      const status = box().querySelector('[role=status]')!
      status.textContent = message
      if (p.problem()) box().querySelector<HTMLButtonElement>('[data-cfg=save]')!.disabled = true
      if (issue === 'stale') {
        box().querySelector<HTMLElement>('[data-current]')!.textContent =
          w('previous') + ' · ' + p.get(editing)
        box().querySelector<HTMLButtonElement>('[data-cfg=save]')!.disabled = true
        status.innerHTML =
          e(message) +
          ' · ' +
          text('revision') +
          ' ' +
          p.profile().revision +
          button('reload', 'reload')
      }
      box().querySelector<HTMLInputElement>('[data-alias]')?.focus()
      return
    }
    draw(focus, message)
  }
  function handle(action: string, id: Id) {
    if (pending) return
    remember()
    if (action === 'close') close()
    if (action === 'back') {
      close()
      draft()
    }
    if (action === 'pick') {
      close()
      pick(true)
    }
    if (action === 'word') {
      editing = id
      base = p.profile().revision
      draw('[data-alias]')
      box().querySelector<HTMLInputElement>('[data-alias]')!.select()
    }
    if (action === 'reload' && editing) {
      const field = box().querySelector<HTMLInputElement>('[data-alias]')!,
        value = field.value
      base = p.profile().revision
      draw('[data-alias]')
      box().querySelector<HTMLInputElement>('[data-alias]')!.value = value
    }
    if (action === 'cancel') cancel()
    if (
      action === 'save' &&
      editing &&
      !box().querySelector<HTMLButtonElement>('[data-cfg=save]')!.disabled
    )
      void update(
        operations.rename(
          editing as `word.${Word}`,
          box().querySelector<HTMLInputElement>('[data-alias]')!.value,
        ),
        '',
        base,
      )
    if (action === 'reset' || action === 'pin')
      void update(operations[action](scope(id), id), '[data-info="' + id + '"] summary')
  }
  function attach() {
    const el = box()
    // Tab may stop on a sliver of a partially visible section. Reveal
    // the new target after Chromium has performed its own focus scroll.
    if (desktop) el.addEventListener('keyup', ev => {
      if (ev.key !== 'Tab') return
      const item = ev.target as HTMLElement
      const strip = item.closest('aside')
      if (strip && strip.scrollWidth > strip.clientWidth)
        item.scrollIntoView({ block: 'nearest', inline: 'center' })
    })
    el.onclick = (ev) => {
      ev.stopPropagation()
      const choice = (ev.target as Element).closest<HTMLElement>('[data-section],[data-mode]')
      if (choice && !pending) {
        remember()
        if (choice.dataset.section) {
          section = choice.dataset.section as typeof section
          query = ''
          draw('[data-section="' + section + '"]')
          el.querySelector('[data-list]')!.scrollTop = 0
        } else if (!p.problem()) {
          void update({ id: 'theme', scope: 'application', value: choice.dataset.mode }, '[data-mode="' + choice.dataset.mode + '"]')
        }
        return
      }
      const b = (ev.target as Element).closest<HTMLElement>('[data-cfg]')
      if (b) handle(b.dataset.cfg!, b.dataset.id as Id)
    }
    el.oninput = (ev) => {
      const input = ev.target as HTMLInputElement
      if (input.hasAttribute('data-filter')) {
        query = input.value
        for (const tab of el.querySelectorAll<HTMLElement>('[data-section]')) {
          if (!query && tab.dataset.section === section) tab.setAttribute('aria-current', 'true')
          else tab.removeAttribute('aria-current')
        }
        el.querySelector('[data-list]')!.innerHTML = list()
      }
    }
    el.onchange = (ev) => {
      const control = ev.target as HTMLSelectElement
      if (control.tagName !== 'SELECT') return
      remember()
      const id = (control.dataset.layer ?? control.dataset.control) as Id
      const d = catalog[id],
        i = control.selectedIndex
      if (control.dataset.layer) {
        scopes.set(id, control.value as Scope)
        draw('[data-layer="' + id + '"]')
      } else {
        const value =
          d.kind === 'scale'
            ? d.min + d.step * i
            : d.kind === 'choice'
              ? d.options[i][0]
              : d.kind === 'binding'
                ? d.chords[i]
                : undefined
        void update({ scope: scope(id), id, value }, '[data-control="' + id + '"]')
      }
    }
    el.oncancel = (event) => {
      event.preventDefault()
      if (!pending) cancel()
    }
    el.onkeydown = (event) => {
      event.stopPropagation()
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Enter' && (event.target as Element).hasAttribute('data-alias')) {
        event.preventDefault()
        if (!event.repeat) handle('save', editing!)
      }
    }
  }
  function apply() {
    root.dataset.reduce = String(p.get('reduce'))
    for (const key of ['feedback', 'press', 'identity', 'answer', 'underway', 'atwork', 'sending', 'loading'] as const)
      root.toggleAttribute('data-no-' + key, !p.get(key))
    root.dataset.focus = String(p.get('focus'))
    for (const el of root.querySelectorAll<HTMLElement>('[data-word]'))
      el.textContent = w(el.dataset.word as Word)
    for (const el of root.querySelectorAll<HTMLElement>('[data-aria]'))
      el.setAttribute('aria-label', w(el.dataset.aria as Word))
    for (const el of root.querySelectorAll<HTMLInputElement>('[data-recipient]'))
      el.placeholder = el.dataset.recipient ? w('message') + ' ' + el.dataset.recipient : w('message') + '…'
    for (const el of root.querySelectorAll<HTMLElement>('[data-do]')) {
      const key =
        el.dataset.do === 'swap-turn' ? (el.dataset.rename as Word) : actions[el.dataset.do!]
      if (!key) continue
      el.dataset.rename = key
      if (el.querySelector('svg')) {
        el.title = w(key)
        el.setAttribute(
          'aria-label',
          w(key) === english[key] ? w(key) : w(key) + ' · ' + english[key],
        )
      } else el.textContent = w(key)
    }
    for (const title of root.querySelectorAll<HTMLElement>('nav button [data-word]')) {
      const key = title.dataset.word as Word
      const button = title.closest('button')!
      const label = w(key)
      button.setAttribute(
        'aria-label',
        label === english[key] ? label : label + ' · ' + english[key],
      )
    }
    const hint = root.querySelector<HTMLElement>('[data-hint]')
    if (hint) hint.textContent = '⌘' + p.get('search')
    if (box().open && !pending && !editing) {
      const focused = box().querySelector<HTMLElement>(':focus')
      const control = focused?.dataset.control
      const layer = focused?.dataset.layer
      const group = focused?.parentElement?.dataset.group
      remember()
      draw(
        control
          ? '[data-control="' + control + '"]'
          : layer
            ? '[data-layer="' + layer + '"]'
            : group
              ? '[data-group="' + group + '"] > summary'
              : focused?.hasAttribute('data-filter')
                ? '[data-filter]'
                : 'button',
      )
    }
  }
  // Without a crew there are no Conversation defaults to set.
  function crew(has: boolean) {
    if (crewed === has) return
    crewed = has
    if (!has && section === 'behavior') section = 'appearance'
    if (!box().open || pending || editing) return
    const focused = box().querySelector<HTMLElement>(':focus')
    remember()
    draw(focused?.dataset.control ? '[data-control="' + focused.dataset.control + '"]' :
      focused?.dataset.section ? '[data-section="' + focused.dataset.section + '"]' :
        focused?.hasAttribute('data-filter') ? '[data-filter]' : '[data-section="' + section + '"]')
  }
  function invoke(node: Element) {
    const el =
      node.closest<HTMLElement>('button')?.querySelector<HTMLElement>('[data-word]') ??
      node.closest<HTMLElement>('[data-rename],[data-word],[data-aria]')
    if (!el) return
    const dynamic = node.closest<HTMLElement>('[data-do]')?.dataset.do
    const key = ((dynamic && actions[dynamic]) ||
      (el.dataset.rename ?? el.dataset.word ?? el.dataset.aria)) as Word
    open(key, el.closest<HTMLElement>('button,textarea') ?? el)
  }
  root.addEventListener(
    'click',
    (event) => {
      if (!renaming) return
      event.preventDefault()
      event.stopImmediatePropagation()
      if ((event.target as Element).closest('[data-done]')) {
        pick(false)
        target?.focus()
        return
      }
      invoke(event.target as Element)
    },
    true,
  )
  root.addEventListener(
    'keydown',
    (event) => {
      if (event.repeat && event.key === 'Enter' && !event.isComposing && !event.shiftKey) {
        event.preventDefault()
        event.stopImmediatePropagation()
        return
      }
      if (root.querySelector('dialog[open]')) return
      if (event.isComposing || event.keyCode === 229) {
        if (renaming) event.stopImmediatePropagation()
        return
      }
      if (renaming && event.key === 'Escape') {
        pick(false)
        event.preventDefault()
        return
      }
      if (renaming && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        event.stopImmediatePropagation()
        return
      }
      if (renaming && (event.target as Element).closest('[data-done]')) return
      if (event.key === 'F2' || (renaming && ['Enter', ' '].includes(event.key))) {
        event.preventDefault()
        event.stopImmediatePropagation()
        if (!event.repeat) invoke(event.target as Element)
      }
    },
    true,
  )
  return { attach, apply, open, update, forgetSelection, crew }
}
