// Only the disposable Voyage stage provides this capability. The main process
// independently checks enrollment, sender, action, current head and evidence.
if (process.argv.includes('--operator-view')) {
  const actions = {}
  if (process.argv.includes('--operator-control')) {
    let gesture
    window.addEventListener('click', event => {
      gesture = event.isTrusted && event.target.closest?.('button[data-operator-action]:enabled')?.dataset.operatorAction
      setTimeout(() => { gesture = undefined }, 0)
    }, true)
    actions.act = (action, head, goal) => {
      if (!gesture || gesture !== action || !Number.isSafeInteger(head)) return Promise.resolve(false)
      gesture = undefined
      return ipc.invoke('operator-action', action, head, action === 'plan' ? goal : undefined)
    }
  }
  if (process.argv.includes('--journal-view')) {
    // A Voyage is chosen, and an answer recorded, only from a trusted press of
    // its own button, once. The host checks the rest.
    let pressed
    window.addEventListener('click', event => {
      const button = event.isTrusted && event.target.closest?.('button[data-voyage-row]:enabled, button[data-sitting]:enabled, button[data-recheck]:enabled, button[data-visual]:enabled')
      pressed = button?.dataset?.visual ? 'visual:' + button.dataset.visual : button?.dataset?.recheck ? 'recheck:' + button.dataset.recheck : button ? (button.dataset.sitting ? 'act:' + button.dataset.sitting : 'choose:' + button.dataset.slug) : undefined
      setTimeout(() => { pressed = undefined }, 0)
    }, true)
    const consume = permit => {
      const ok = pressed === permit
      pressed = undefined
      return ok
    }
    if (process.argv.includes('--journal-only') && process.argv.includes('--crew-status')) {
      let checking = false
      window.addEventListener('click', event => {
        checking = !!(event.isTrusted && event.target.closest?.('button[data-check-roster]:enabled'))
        setTimeout(() => { checking = false }, 0)
      }, true)
      actions.roster = () => {
        if (!checking) return Promise.resolve(null)
        checking = false
        return ipc.invoke('journal-roster')
      }
    }
    actions.visual = ticket => typeof ticket==='string' && consume('visual:' + ticket)
      ? ipc.invoke('journal-visual',ticket) : Promise.resolve(null)
    actions.recheck = ticket => typeof ticket === 'string' && consume('recheck:' + ticket)
      ? ipc.invoke('journal-recheck', ticket) : Promise.resolve(false)
    // Reads only, and names nothing, so it needs no press.
    actions.records = () => ipc.invoke('journal-records')
    actions.choose = slug => consume('choose:' + slug) ? ipc.invoke('journal-choose', slug) : Promise.resolve(false)
    actions.answer = request => request && typeof request === 'object' && consume('act:' + request.target)
      ? ipc.invoke('sitting-act', request) : Promise.resolve(false)
  }
  if (process.argv.includes('--journal-view') && !process.argv.includes('--journal-only')) {
    // A crew action goes out only from a trusted press of its own button, or
    // Return in that role's composer, once. The permit names the answer too, so
    // a press of Deny can't send an allow, and a send names the words in the
    // composer at the press, so other words can't go out under it.
    // It names the recipient that composer showed too, the role or one local
    // session, so a send can't go to another. A composer that shows neither sends nothing.
    let crewPressed
    const crewPress = permit => {
      crewPressed = permit
      setTimeout(() => { crewPressed = undefined }, 0)
    }
    const words = field => field ? [field.value, field.dataset.conversation ?? null, field.dataset.crewTarget ?? null, field.dataset.workKey ?? null] : null
    // A hidden pane may still contain another draft for the very same role.
    const composer = (button, role) => {
      const fields = button.closest('form[data-crew-compose]')?.querySelectorAll('textarea')
      if (fields?.length !== 1) return null
      const field = fields[0]
      return field.dataset.crewComposer === role && !field.disabled && !field.hidden ? field : null
    }
    window.addEventListener('click', event => {
      const b = event.isTrusted && event.target.closest?.('button[data-crew-action]:enabled')
      const d = b && b.dataset, role = d && (d.crewRole ?? '')
      crewPress(b ? JSON.stringify([d.crewAction, role, d.crewId ?? '', d.crewBehavior ?? '', d.crewAction === 'send' ? words(composer(b, role)) : null]) : undefined)
    }, true)
    window.addEventListener('keydown', event => {
      if (event.repeat && event.key === 'Enter') { crewPressed = undefined; return }
      const field = event.isTrusted && event.key === 'Enter' && !event.shiftKey && !event.isComposing &&
        event.target.closest?.('textarea[data-crew-composer]:enabled')
      if (field) crewPress(JSON.stringify(['send', field.dataset.crewComposer, '', '', words(field)]))
    }, true)
    const crewConsume = permit => {
      const ok = crewPressed !== undefined && crewPressed === permit
      crewPressed = undefined
      return ok
    }
    actions.crew = {
      read: () => ipc.invoke('crew-read'),
      cancelCheck: id => typeof id === 'string' ? ipc.invoke('crew-cancel-check', id) : Promise.resolve(false),
      act: request => request && typeof request === 'object' &&
        crewConsume(JSON.stringify([request.action, request.role, request.id ?? '', request.behavior ?? '', request.action === 'send' ? [request.text, request.conversation === undefined ? null : String(request.conversation), request.local === true ? `local:${request.generation ?? ''}` : 'role', request.workKey ?? null] : null]))
        ? ipc.invoke('crew-act', request) : Promise.resolve(false),
      quit: () => crewConsume(JSON.stringify(['quit', '', '', '', null])) ? ipc.invoke('crew-quit') : Promise.resolve(false),
      changed: fn => subscribe('crew-changed', fn),
    }
    if (process.argv.includes('--crew-structure')) {
      // Only one role, captured at the trusted press. Never forward a
      // renderer-supplied snapshot, caller, key, Ship or operation.
      let edit
      window.addEventListener('click', event => {
        edit = undefined
        const button = event.isTrusted && event.target.closest?.('button[data-save-structure]:enabled')
        const sheet = button && button.closest('dialog[open]')
        if (!sheet) return
        const parent = sheet.querySelector('select')?.value
        const words = sheet.querySelector('textarea')?.value
        if (typeof parent !== 'string' || typeof words !== 'string') return
        const request = edit = { revision: Number(button.dataset.revision), role: button.dataset.saveStructure, parent, words }
        setTimeout(() => { if (edit === request) edit = undefined }, 0)
      }, true)
      actions.crew.structure = {
        read: () => ipc.invoke('structure-read'),
        save: change => {
          const request = edit
          edit = undefined
          const row = request && Array.isArray(change?.roles) && change.roles.find(r => r.id === request.role)
          if (!row || change.expected_revision !== request.revision || (row.reports_to ?? '') !== request.parent ||
              (row.responsibilities ?? '') !== (request.words.trim() ? request.words : '')) return Promise.resolve({ state: 'cancelled' })
          return ipc.invoke('structure-edit', request)
        },
      }
    }
  }
  if (process.argv.includes('--journal-view') && !process.argv.includes('--journal-only') && process.argv.includes('--pages')) {
    // A save goes out on a trusted press of that draft's own button, or ⌘S for the one Page
    // on screen, once. Without a press, only words the owner's own hands left in a Page on
    // screen go out, see `automatic`. Reads and drafts on this Mac need no press.
    let saving
    const press = permit => {
      saving = permit
      setTimeout(() => { if (saving === permit) saving = undefined }, 0)
    }
    window.addEventListener('click', event => {
      const button = event.isTrusted && event.target.closest?.('button[data-page-save]:enabled')
      press(button ? { id: button.dataset.pageSave, mine: button.dataset.mine === 'true' } : undefined)
    }, true)
    // The only editor shown.
    const editorOnScreen = () => {
      const shown = [...document.querySelectorAll('[data-page-editor]')].filter(el =>
        el.isConnected && !el.closest('[inert],[hidden]') && el.checkVisibility({ visibilityProperty: true }))
      return shown.length === 1 ? shown[0] : undefined
    }
    // From outside an editor, the only one shown, with no dialog over it.
    const editorShown = () => document.querySelector('dialog[open]') ? undefined : editorOnScreen()
    window.addEventListener('keydown', event => {
      const wanted = event.isTrusted && !event.repeat && event.key?.toLowerCase() === 's' && (event.metaKey || event.ctrlKey) &&
        !event.shiftKey && !event.altKey
      const editor = wanted && (event.target.closest?.('[data-page-editor]') || editorShown())
      press(editor ? { id: editor.dataset.pageEditor, mine: false } : undefined)
    }, true)

    // Automatic saves. The page is not trusted to say what he wrote, so this keeps its own
    // reading of the Page on screen, and follows it from one trusted input to the next. A
    // change is his when it is no more than that input could make: the letters typed or
    // pasted, the selection gone, a box ticked, a step undone. Anything else that changes the
    // text ends the record, and that text then needs a press.
    //
    // A Page is read as one string: its title, then each block as a sign for its kind and its words.
    const SIGN = { Paragraph: '\x01', Heading: '\x02', Bullet: '\x03', Quote: '\x04', 'To-do': '\x05' }, DONE = '\x06'
    const signs = /[\x01-\x06]/g
    const plain = text => text.replace(signs, ' ')
    const BLANK = SIGN.Paragraph
    // As model/page.ts reads a stored paragraph.
    const prefix = /^(## |> |- \[([ xX])\] |- )/, box = /^\[[ xX]\] /
    function stored(text) {
      const [mark = '', , tick] = prefix.exec(text) ?? [], own = text.slice(mark.length)
      const kind = tick ? (tick === ' ' ? SIGN['To-do'] : DONE) : { '': SIGN.Paragraph, '## ': SIGN.Heading, '> ': SIGN.Quote, '- ': SIGN.Bullet }[mark]
      const start = kind === SIGN.Paragraph ? prefix : kind === SIGN.Bullet ? box : undefined
      return kind + plain(start && own[0] === '\\' && (own[1] === '\\' || start.test(own.slice(1))) ? own.slice(1) : own)
    }
    const written = (title, texts) => plain(title) + (texts.length ? texts.map(stored).join('') : BLANK)
    const ofDraft = draft => { try { return written(draft.title, draft.parts.map(p => p.text)) } catch { /* Not a draft. */ } }
    // What an editor shows. `flipped` is a box a press has already turned. Undefined when it shows no text to write in,
    // or has words outside its blocks.
    function look(editor, flipped) {
      const title = editor.querySelector('[aria-label="Page title"]')?.value, body = editor.querySelector('[data-page-text]')
      if (typeof title !== 'string' || !body) return
      let text = plain(title), size = 0
      for (const block of body.querySelectorAll('[data-page-block]')) {
        const words = block.querySelector('[data-words]').textContent, tick = block.querySelector('input'), sign = SIGN[block.dataset.blockKind]
        if (!sign) return
        size += words.length
        text += (sign === SIGN['To-do'] && tick.checked !== (tick === flipped) ? DONE : sign) + plain(words)
      }
      return text.length > plain(title).length && size === body.textContent.length ? text : undefined
    }

    // One record for each Page written in: its text as his last input left it, the changes that
    // led there, and whether any of it is not yet sent. `on` is the revision it stands on, once
    // the Engine has said so here. `start` is the text it was first seen with, which must be a
    // text the Engine gave for the revision a save names.
    let current, due
    const others = [], known = new Map(), KNOWN = 500, LOG = 5000
    const at = (page, revision) => page + ':' + revision
    function learn(version) {
      if (!version) return
      const here = at(version.page, version.revision)
      known.delete(here)
      known.set(here, written(version.title, version.paragraphs.map(p => p.text)))
      if (known.size > KNOWN) known.delete(known.keys().next().value)
      return here
    }
    // The record of a text. A Page left and opened again, or a draft given a new name, goes on with the one it had.
    function record(id, text) {
      const found = [current, ...others].find(r => r?.id === id && r.text === text) ?? [current, ...others].find(r => r?.text === text)
      const next = found ?? { text, start: text, log: [], step: 0 }
      // Nothing of his is waiting in it, so it starts again from the text the Engine gave, at whichever
      // revision has that text now.
      if (!next.typed && (text === BLANK || [...known.values()].includes(text))) Object.assign(next, { on: undefined, start: text })
      // A draft has a new name after each save, given at the first change.
      next.id = id
      if (next !== current) {
        const from = others.indexOf(next)
        if (from >= 0) others.splice(from, 1)
        if (current) others.push(current)
        if (others.length > 30) others.shift()
        current = next
      }
      return next
    }
    function changed(was, now) {
      const most = Math.min(was.length, now.length)
      let head = 0, tail = 0
      while (head < most && was[head] === now[head]) head++
      while (tail < most - head && was.at(-1 - tail) === now.at(-1 - tail)) tail++
      return { head, out: was.slice(head, was.length - tail), put: now.slice(head, now.length - tail) }
    }
    const body = text => text.slice(text.search(/[\x01-\x06]/)), size = text => text.replace(signs, '').length
    // Every piece of new text is in what was typed or pasted, in that order.
    const within = (put, data) => {
      let from = 0
      return put.split(signs).every(piece => {
        const found = piece ? data.indexOf(piece, from) : from
        from = found + piece.length
        return found >= 0
      })
    }
    // His step, which ends any redo.
    const took = (r, ...changes) => {
      r.log.splice(r.step, Infinity, ...changes)
      while (r.log.length > LOG) r.log.shift()
      r.step = r.log.length
      return true
    }
    // An input that puts in `data` and takes out no more than `gone` letters, in the title or in the text.
    const edits = (inTitle, data, gone) => (r, now) => {
      if (inTitle ? body(r.text) !== body(now) : r.text.slice(0, -body(r.text).length) !== now.slice(0, -body(now).length)) return false
      const given = plain(data.replace(/\r\n?/g, '\n').replaceAll('\0', '')), fits = put => within(put, given) || (inTitle && within(put, given.replace(/\n+/g, ' ')))
      const could = ({ head, out, put }) => {
        if (size(out) > gone) return false
        if (fits(put)) return true
        // Among repeated letters the same change can be read as starting further back.
        for (let by = 1; !out && by <= Math.min(put.length, head, 2000) && now[head - by] === now[head - by + put.length]; by++) if (fits(now.slice(head - by, head - by + put.length))) return true
        return false
      }
      const change = changed(r.text, now)
      if (could(change)) return took(r, change)
      // A space after a mark at the start of a block takes both away and gives the block its kind.
      // Undo goes back through the two before it goes back to the mark alone.
      const start = r.text.slice(0, change.head + 1).search(/[\x01-\x06][^\x01-\x06]*$/)
      const mark = given === ' ' && start >= 0 && /^(##?|[>*•-]|\[[ x]?\])/i.exec(r.text.slice(start + 1))?.[0].length
      if (!mark || !could(changed(r.text.slice(0, start) + now[start] + r.text.slice(start + 1 + mark), now))) return false
      const whole = r.text.slice(0, start + 1 + mark) + ' ' + r.text.slice(start + 1 + mark)
      return took(r, ...(gone ? [change] : [changed(r.text, whole), changed(whole, now)]))
    }
    const ticks = allowed => (r, now) => {
      if (r.text.length !== now.length) return false
      let block = -1
      for (let i = 0; i < now.length; i++) {
        const sign = now[i] <= DONE && now[i] >= BLANK
        if (sign) block++
        if (now[i] !== r.text[i] && !(sign && now[i] >= SIGN['To-do'] && r.text[i] >= SIGN['To-do'] && r.text[i] <= DONE && allowed.has(block))) return false
      }
      return took(r, changed(r.text, now))
    }
    // Undo and redo give back only a text this record has been through.
    const steps = (r, now) => {
      for (const back of [true, false]) {
        let text = r.text
        for (let i = r.step; back ? i > 0 : i < r.log.length;) {
          const { head, out, put } = r.log[back ? --i : i++], [from, to] = back ? [put, out] : [out, put]
          text = text.slice(0, head) + to + text.slice(head + from.length)
          if (text !== now) continue
          r.step = i
          return true
        }
      }
      return false
    }
    // Reads the Page once an input has had its effect, and before the next one has any.
    function settle(flipped) {
      const was = due
      due = undefined
      if (!was || !was.editor.isConnected) return
      const now = look(was.editor, flipped)
      if (now === undefined || now === was.record.text || !was.may(was.record, now)) return
      was.record.text = now
      was.record.typed = true
    }
    function input(editor, may, flipped) {
      settle(flipped)
      const text = editor && look(editor, flipped)
      if (text === undefined) return
      const next = due = { editor, may, record: record(editor.dataset.pageEditor, text) }
      setTimeout(() => { if (due === next) settle() }, 0)
    }
    // The editor on screen, when a trusted event is in its title or its text.
    const writingIn = event => {
      const field = event.isTrusted && event.target.closest?.('[data-page-text],[aria-label="Page title"]'), editor = field && editorOnScreen()
      return editor && editor.contains(field) ? { editor, title: field.matches('[data-page-text]') ? undefined : field } : undefined
    }
    const chosen = title => {
      if (title) return title.selectionEnd - title.selectionStart
      const all = document.getSelection()
      return all.rangeCount ? all.getRangeAt(0).toString().length : 0
    }
    // Cut and paste are his only just after their own key in the text: a script can ask for both.
    const keyed = {}, soon = key => performance.now() - keyed[key] < 1000
    let composed = 0
    // Commands a script gives change the text with no `beforeinput`, so they are never taken for his.
    window.addEventListener('beforeinput', event => {
      const here = writingIn(event)
      if (!here) return
      const { editor, title } = here, kind = event.inputType
      if (kind.startsWith('history')) return input(editor, steps)
      if (kind === 'insertFromPaste' ? !soon('v') : kind === 'deleteByCut' && !soon('x')) return
      const named = event.getTargetRanges().reduce((n, r) => {
        const range = document.createRange()
        range.setStart(r.startContainer, r.startOffset)
        range.setEnd(r.endContainer, r.endOffset)
        return n + range.toString().length
      }, 0)
      const data = event.data ?? event.dataTransfer?.getData('text/plain') ?? (kind === 'insertLineBreak' ? '\n' : '')
      const gone = title && kind.startsWith('delete') ? title.value.length : Math.max(chosen(title), named, composed)
      composed = kind === 'insertCompositionText' ? data.length : 0
      input(editor, edits(!!title, data, gone))
    }, true)
    window.addEventListener('compositionstart', event => {
      const here = writingIn(event)
      composed = 0
      if (here) input(here.editor, edits(!!here.title, '', chosen(here.title)))
    }, true)
    window.addEventListener('paste', event => {
      const here = soon('v') && writingIn(event)
      if (!here || here.title) return
      let blocks = ''
      try { blocks = JSON.parse(event.clipboardData.getData('application/x-marlotte-blocks')).map(b => b.text).join('\n') } catch { /* From another app. */ }
      const data = event.clipboardData.getData('text/plain'), as = [blocks, data].map(data => edits(false, data, chosen()))
      input(here.editor, (r, now) => as.some(may => may(r, now)))
    }, true)
    window.addEventListener('cut', event => {
      const here = soon('x') && writingIn(event)
      if (here && !here.title) input(here.editor, edits(false, '', chosen()))
    }, true)
    window.addEventListener('click', event => {
      const tick = event.isTrusted && event.target.closest?.('[data-page-text] [data-box] input'), editor = tick && editorOnScreen()
      if (editor && editor.contains(tick)) input(editor, ticks(new Set([[...editor.querySelectorAll('[data-page-block]')].findIndex(b => b.contains(tick))])), tick)
    }, true)
    window.addEventListener('keydown', event => {
      if (!event.isTrusted || !(event.metaKey || event.ctrlKey)) return
      const key = event.key?.toLowerCase(), here = writingIn(event)
      if (key === 'z' && !event.altKey) return input(editorShown(), steps)
      if (!here) return
      for (const k of ['x', 'v']) if (key === k || event.code === 'Key' + k.toUpperCase()) keyed[k] = performance.now()
      if (key !== 'enter' || here.title) return
      const all = document.getSelection(), range = all.rangeCount && all.getRangeAt(0)
      if (range) input(here.editor, ticks(new Set([...here.editor.querySelectorAll('[data-page-block]')].flatMap((b, i) => range.intersectsNode(b) ? [i] : []))))
    }, true)
    // Undo and Redo from the menu bar.
    ipc.on('menu', (_, id) => { if (id === 'undo' || id === 'redo') input(editorShown(), steps) })

    // Six at once, and then one in ten seconds.
    const BURST = 6, EVERY = 10000
    let tokens = BURST, filled = 0
    // The record that lets this very text out without a press. Each text goes once, and again
    // only as the same draft while the Engine has not confirmed it.
    function automatic(draft) {
      const text = ofDraft(draft), here = text !== undefined && at(draft.page, draft.base)
      return here && [current, ...others].find(r => r?.text === text && (r.typed
        ? (r.on ? r.on === here : draft.page === null ? r.id === draft.id && r.start === BLANK : known.get(here) === r.start)
        : r.sent?.id === draft.id && r.sent.text === text && (r.sent.here === here || r.on === here)))
    }
    async function send(draft, pressed) {
      const text = ofDraft(draft), here = text !== undefined && at(draft.page, draft.base)
      // What he presses Save on is his from then on.
      const own = pressed ? text !== undefined && record(draft.id, text) : automatic(draft)
      const sent = { id: draft.id, text, here }
      if (own) Object.assign(own, { typed: false, sent })
      const said = await ipc.invoke('pages-save', draft, pressed?.mine ?? false)
      learn(said?.current)
      const now = said?.state === 'saved' && learn(said.version)
      if (now && own) {
        own.on = now
        if (own.sent?.text === known.get(now)) own.sent = undefined
      }
      return said
    }
    const heard = async asked => {
      const said = await asked
      learn(said?.version)
      return said
    }
    actions.pages = {
      list: () => ipc.invoke('pages-list'),
      read: (page, revision) => heard(ipc.invoke('pages-read', page, revision)),
      draft: id => ipc.invoke('pages-draft', id),
      keep: draft => ipc.invoke('pages-keep', draft),
      discard: (id, agreed) => heard(ipc.invoke('pages-discard', id, agreed)),
      useSaved: draft => heard(ipc.invoke('pages-use-saved', draft)),
      save: (draft, mine = false) => {
        const permit = saving
        saving = undefined
        settle()
        if (permit && permit.id === draft?.id && permit.mine === mine) return send(draft, permit)
        if (mine || !automatic(draft)) return Promise.resolve({ state: 'unsent' })
        const now = performance.now()
        tokens = Math.min(BURST, tokens + (now - filled) / EVERY)
        filled = now
        if (tokens < 1) return Promise.resolve({ state: 'unsent', wait: Math.ceil((1 - tokens) * EVERY) })
        tokens--
        return send(draft)
      },
    }
  }
  contextBridge.exposeInMainWorld('offlineVoyage', {
    ...actions, buildPlan: true, operator: true, journal: process.argv.includes('--journal-view'),
    observe: () => ipc.invoke('operator-read'),
    changed: (fn) => subscribe('voyage-changed', fn),
  })
}
const buildPlan = process.argv.includes('--build-plan')
if (buildPlan || process.argv.includes('--offline-voyage')) {
  let click
  window.addEventListener(
    'click',
    (event) => {
      click = undefined
      if (!event.isTrusted) return
      const button = event.target.closest?.('button:enabled')
      if (button)
        click = {
          head: button.dataset.head,
          action: button.dataset.journey || button.dataset.file || button.dataset.account,
          index: button.dataset.part,
          attempt: button.dataset.attempt,
          manifest: button.dataset.manifest,
        }
      setTimeout(() => {
        click = undefined
      }, 0)
    },
    true,
  )
  function consumeClick(action, index, attempt, manifest, head) {
    const permit = click
    click = undefined
    if (
      !permit ||
      permit.action !== action ||
      (buildPlan && index === undefined && permit.head !== String(head)) ||
      permit.index !== index ||
      permit.attempt !== attempt ||
      permit.manifest !== manifest
    )
      throw Error('Gesture required')
  }
  contextBridge.exposeInMainWorld('offlineVoyage', {
    buildPlan,
    read: () => ipc.invoke('voyage-read'),
    command: (action, head) => {
      consumeClick(action, undefined, undefined, undefined, head)
      return ipc.invoke('voyage-action', action, head)
    },
    account: (action, head) => {
      if (!buildPlan || !/^(check|disconnect)-(claude|codex)$/.test(action)) throw Error('Unavailable')
      consumeClick(action, undefined, undefined, undefined, head)
      return ipc.invoke('account-action', action, head)
    },
    file: (op, attempt, manifest, index) => {
      consumeClick(op, String(index), attempt, manifest)
      return ipc.invoke('voyage-file', op, attempt, manifest, index)
    },
    close: () => ipc.invoke('voyage-close'),
    changed: (fn) => subscribe('voyage-changed', fn),
    dismissed: (fn) => subscribe('voyage-dismissed', fn),
  })
}
