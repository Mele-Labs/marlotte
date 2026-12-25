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
      if (!event.isTrusted) return
      const button = event.target.closest?.('button[data-voyage-row]:enabled, button[data-quiz-open]:enabled, button[data-notice][data-slug]:enabled, button[data-sitting]:enabled, button[data-recheck]:enabled, button[data-visual]:enabled, button[data-open-evidence]:enabled')
      pressed = button?.dataset?.openEvidence ? 'evidence:' + button.dataset.openEvidence : button?.dataset?.visual ? 'visual:' + button.dataset.visual : button?.dataset?.recheck ? 'recheck:' + button.dataset.recheck : button ? (button.dataset.sitting ? 'act:' + button.dataset.sitting + (button.dataset.handback ? ':' + button.dataset.handback : '') : 'choose:' + (button.dataset.slug ?? button.dataset.quizOpen)) : undefined
      setTimeout(() => { pressed = undefined }, 0)
    }, true)
    // ⌘↵ in an answer is a press of that form's own Record answer. The page then clicks the button
    // itself, and that click, which isn't his, leaves this press as it is.
    window.addEventListener('keydown', event => {
      if (!event.isTrusted || event.repeat || event.isComposing || event.key !== 'Enter' || !event.metaKey || event.shiftKey || event.altKey || event.ctrlKey) return
      const button = event.target.closest?.('form[data-answer]')?.querySelector('button[data-sitting-action=answer]:enabled')
      if (!button) return
      pressed = 'act:' + button.dataset.sitting
      setTimeout(() => { pressed = undefined }, 0)
    }, true)
    if (process.argv.includes('--attention')) actions.attention = attentionActions(ipc, subscribe, press => { pressed = press })
    const consume = permit => {
      const ok = pressed === permit
      pressed = undefined
      return ok
    }
    if (process.argv.includes('--journal-only') && process.argv.includes('--crew-status')) {
      const checked = pressOf('button[data-check-roster]:enabled')
      actions.roster = () => checked() ? ipc.invoke('journal-roster') : Promise.resolve(null)
    }
    actions.visual = ticket => typeof ticket==='string' && consume('visual:' + ticket)
      ? ipc.invoke('journal-visual',ticket) : Promise.resolve(null)
    // A picture in the result on show. It is only drawn, so it needs no press.
    actions.picture = ticket => typeof ticket === 'string' && /^(?:work|result)-/.test(ticket) ? ipc.invoke('journal-visual', ticket) : Promise.resolve(null)
    actions.evidence = ticket => typeof ticket === 'string' && consume('evidence:' + ticket)
      ? ipc.invoke('journal-evidence', ticket) : Promise.resolve(null)
    // Unsent words, kept on this Mac. Neither sends anything, so neither needs a press.
    actions.drafts = { read: () => ipc.invoke('voyage-drafts-read'), keep: kept => ipc.invoke('voyage-drafts-keep', kept) }
    actions.recheck = ticket => typeof ticket === 'string' && consume('recheck:' + ticket)
      ? ipc.invoke('journal-recheck', ticket) : Promise.resolve(false)
    // Reads only, and names nothing, so it needs no press.
    actions.records = () => ipc.invoke('journal-records')
    actions.planOf = page => ipc.invoke('journal-plan-of', page)
    actions.naming = page => ipc.invoke('journal-naming', page)
    actions.choose = slug => consume('choose:' + slug) || linkPress.consume(slug) ? ipc.invoke('journal-choose', slug) : Promise.resolve(false)
    // Only a Voyage First mate has just recorded, which the host checks. Nothing else opens without a press.
    actions.followNew = slug => ipc.invoke('journal-follow-new', slug)
    // The owner went on in the Voyage on show while another was opening. It names nothing: main keeps the one it has.
    actions.stay = () => navigator.userActivation.isActive ? ipc.invoke('journal-stay') : Promise.resolve(false)
    actions.answer = request => request && typeof request === 'object' && consume('act:' + request.target + (request.handback ? ':' + request.handback : ''))
      ? ipc.invoke('sitting-act', request) : Promise.resolve(false)
    // A quiz answer goes out from a trusted press of its button, or ⌘↵ in the quiz, once. The permit is what
    // was pressed, on which question, and the choice and words there at that moment, so nothing else can go.
    let quizPress
    const quizPressed = button => {
      const { quizPress: act, quizOn: on } = button?.dataset ?? {}
      const form = act === 'answer' ? button.closest('[data-quiz]')?.querySelector('[data-quiz-form]') : act === 'change' && button.closest('[data-approve]')?.querySelector('[data-approve-form]')
      quizPress = act && JSON.stringify([act, on, ...(form ? [form.querySelector('input:checked')?.value ?? null, form.querySelector('textarea').value.trim()] : [])])
      setTimeout(() => { quizPress = undefined }, 0)
    }
    window.addEventListener('click', event => { if (event.isTrusted) quizPressed(event.target.closest?.('button[data-quiz-press]:enabled')) }, true)
    window.addEventListener('keydown', event => {
      if (event.isTrusted && !event.repeat && event.key === 'Enter' && event.metaKey) quizPressed(event.target.closest?.('[data-quiz]')?.querySelector('button[data-quiz-press=answer]:enabled') ?? event.target.closest?.('[data-approve]')?.querySelector('button[data-quiz-press=change]:enabled'))
    }, true)
    actions.quiz = request => {
      const { action, voyage, question, pick, words } = request ?? {}
      const ok = quizPress !== undefined && quizPress === JSON.stringify(['answer', 'change'].includes(action) ? [action, question, pick === undefined ? null : String(pick), String(words).trim()] : [action, ['skip', 'approve', 'start', 'retry', 'bring', 'leave', 'there', 'close', 'reopen', 'ruling', 'ruling-back'].includes(action) ? question : voyage])
      quizPress = undefined
      return ok ? ipc.invoke('quiz-act', request) : Promise.resolve(false)
    }
  }
  if (process.argv.includes('--journal-view') && !process.argv.includes('--journal-only')) {
    // A crew action goes out only from a trusted press of its own button, or
    // Return in that role's composer, once. The permit names the answer too, so
    // a press of Deny can't send an allow, and a send names the words in the
    // composer at the press, so other words can't go out under it.
    // It names the recipient that composer showed too, the role or one local
    // session, so a send can't go to another. A composer that shows neither sends nothing.
    let crewPressed, started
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
    // One press, one use: a Return in the owner's own session's box is `started` below too.
    const crewConsume = permit => {
      const ok = crewPressed !== undefined && crewPressed === permit
      crewPressed = undefined
      if (ok) started = undefined
      return ok
    }
    // A press of Send while the role is busy keeps its permit, for the key main wrote those words down under,
    // once. Asked again with that key, the answer is the one the first asking got.
    const crewHeld = new Map(), crewKey = request => JSON.stringify([request.role, request.id])
    const crewGo = request => {
      const out = ipc.invoke('crew-act', request)
      if (request.action === 'resend') crewHeld.set(crewKey(request), out)
      return out
    }
    const permitOf = request => JSON.stringify([request.action, request.role, request.id ?? '', request.behavior ?? '', request.action === 'send' ? [request.text, request.conversation === undefined ? null : String(request.conversation), request.local === true ? `local:${request.generation ?? ''}` : 'role', request.workKey ?? null] : null])
    actions.crew = {
      read: () => ipc.invoke('crew-read'),
      cancelCheck: id => typeof id === 'string' ? ipc.invoke('crew-cancel-check', id) : Promise.resolve(false),
      act: request => {
        if (!request || typeof request !== 'object') return Promise.resolve(false)
        if (crewConsume(permitOf(request))) return crewGo(request)
        const kept = request.action === 'resend' && crewHeld.get(crewKey(request))
        return kept === true ? crewGo(request) : kept || Promise.resolve(false)
      },
      // A new message is written down first. One that is already only waits again.
      hold: async request => {
        if (!['send', 'resend'].includes(request?.action) || !crewConsume(permitOf(request))) return false
        const { role, id } = request, out = request.action === 'send' ? await ipc.invoke('crew-act', { ...request, action: 'hold' }) : { ok: true, id }
        if (out?.ok) crewHeld.set(crewKey({ role, id: out.id }), true)
        return out
      },
      release: request => { crewHeld.delete(crewKey(request)) },
      quit: () => crewConsume(JSON.stringify(['quit', '', '', '', null])) ? ipc.invoke('crew-quit') : Promise.resolve(false),
      changed: fn => subscribe('crew-changed', fn),
    }
    // The owner's own Claude Code sessions. A page can read them. Anything that acts needs a real press
    // or keystroke in this window a moment before. Only a press that landed on Send or Start, or Return in that
    // conversation's box, can give a crew member its role, and main is told whether this was one. Asking
    // for a quiz or sending its answers can too, by the permit above. None of this shows that he meant it: a script
    // already in the page could put a button marked as Send under his pointer, or change the words before they go.
    // Nor is a message to a role already held kept to one for each press.
    const starts = (event, of) => {
      started = event.isTrusted && !event.repeat && !event.isComposing ? of(event.target) || undefined : undefined
      setTimeout(() => { started = undefined }, 0)
    }
    const named = action => ['again', 'repeat'].includes(action)
    const runOf = block => block && JSON.stringify(['run', block.closest('[data-own]')?.dataset.own, block.closest('[data-id]')?.dataset.id, Number(block.dataset.ownBlock), block.dataset.ownWorks]) // the message, its place there and the folder shown
    const startOf = (action, at) => JSON.stringify([action, at.dataset.ownFor ?? at.closest('[data-own]')?.dataset.own, named(action) ? at.closest('[data-id]')?.dataset.id : undefined])
    // An answer names the request it is for, as the page does (its item and which of its requests), and what it says. The second press of a double-click is for no one.
    const answerOf = (at, says) => { const ask = at.closest('[data-own-ask]'); return ask?.dataset.request && JSON.stringify(['answer', at.closest('[data-own]')?.dataset.own, ask.dataset.request, says]) }
    const ANSWERS = { allow: 'allow', always: 'always', deny: 'deny', instead: 'deny', answers: 'allow' }
    window.addEventListener('click', event => starts(event, at => {
      const b = at.closest?.('[data-own] button:is([data-own-act=send], [data-own-act=again], [data-own-act=repeat], [data-own-act=retry]):enabled, button[data-own-for][data-own-act=send]:enabled')
      if (b) return startOf(b.dataset.ownAct, b)
      const says = !(event.detail > 1) && at.closest?.('[data-own-ask] button[data-own-act]:enabled')
      return runOf(!(event.detail > 1) && at.closest?.('button[data-own-act=run]:enabled')?.closest('[data-own-block]')) || says && ANSWERS[says.dataset.ownAct] && answerOf(says, ANSWERS[says.dataset.ownAct])
    }), true)
    window.addEventListener('keydown', event => { if (event.key === 'Enter') starts(event, at => {
      if (event.shiftKey || (event.metaKey && at.closest?.('[data-own-block]'))) return event.metaKey && runOf(at.closest?.('[data-own-block]'))
      if (at.matches?.('[data-own] textarea[data-crew-composer]:enabled')) return startOf('send', at)
      // Return in the reply, or on an option of a question.
      if (at.matches?.('[data-own-ask] :is([data-own-words], [data-own-choice]):enabled')) return answerOf(at, at.closest('[data-own-ask]').querySelector('[data-own-act=answers]') ? 'allow' : 'deny')
    }) }, true)
    const start = ({ action, role, id, request, behavior, block, folder }) => { const ok = started !== undefined && started === JSON.stringify(action === 'answer' ? [action, role, id + ' ' + request, behavior] : action === 'run' ? [action, role, id, block, folder] : [action, role, named(action) ? id : undefined]); if (ok || action === 'run') started = undefined; return ok }
    // Send beside a Page waits for the Page to be saved, so its press is held for that one message, for a while.
    const held = new Map()
    let last = 0
    const hold = role => {
      if (typeof role !== 'string' || !start({ action: 'send', role })) return
      crewPressed = undefined
      held.set(++last, role)
      const n = last
      setTimeout(() => { held.delete(n) }, 60_000)
      return n
    }
    const ownAct = ({ held: n, ...request }) => {
      const was = request.action === 'send' && held.has(n) && held.get(n) === request.role
      if (was) held.delete(n)
      else if (request.action !== 'open' && !navigator.userActivation.isActive) return Promise.resolve(false)
      const pressed = was || start(request)
      if (request.action !== 'open') crewPressed = undefined
      // What a session may do is never answered by a script, nor a command played by one.
      if (['answer', 'run'].includes(request.action) && !pressed) return Promise.resolve(false)
      return ipc.invoke('own-act', request, pressed)
    }
    if (process.argv.includes('--own-sessions')) actions.crew.own = {
      page: (role, since) => ipc.invoke('own-page', role, since),
      files: (role, query) => ipc.invoke('own-files', role, query),
      draft: { read: role => ipc.invoke('own-draft-read', role), keep: (role, draft) => ipc.invoke('own-draft-keep', role, draft), picture: src => ipc.invoke('own-draft-picture', src) },
      hold,
      act: request => request && typeof request === 'object' ? ownAct(request) : Promise.resolve(false),
      changed: fn => subscribe('own-changed', fn),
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
    // on screen, or Send beside it, once. An edit lets one more out by itself, see below.
    // Reads and drafts on this Mac need no press.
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

    // Send, beside the one Page on screen: First mate is to read it as it is.
    const BESIDE = '[data-beside] textarea[data-crew-composer]'
    window.addEventListener('click', event => {
      const editor = event.isTrusted && event.target.closest?.('[data-beside] button[data-own-act=send]:enabled') && editorShown()
      if (editor) press({ id: editor.dataset.pageEditor, mine: false })
    }, true)
    window.addEventListener('keydown', event => {
      const sends = event.isTrusted && event.key === 'Enter' && !event.repeat && !event.shiftKey && !event.isComposing && event.target.closest?.(BESIDE)
      const editor = sends && editorShown()
      if (editor) press({ id: editor.dataset.pageEditor, mine: false })
    }, true)

    // Saving by itself. After a real edit in the only editor on screen, one save may go out, of
    // exactly what that editor shows when it is asked for: the Page and revision, the title and
    // each block. Once he has left, it is what the editor showed after his last edit.
    // This does not show that he wrote those words. A script in the page can change what an
    // editor shows, or which Page it names, and have that go out with his next edit, as it can
    // put a Save button under his next press. The Engine keeps every version.
    // A block: its kind and tick, its level and number, what its code is in, and its words with their marks.
    const stretched = all => all.map(({ text, kinds, href }) => [text, kinds.join(), href ?? ''])
    function stored(text) {
      const b = pageText.readText(text)
      return [b.kind + (b.kind === 'to-do' ? b.done : ''), b.level + (b.kind === 'number' ? ':' + b.number : ''), b.info ?? '', stretched(pageText.stretches(b))]
    }
    const MARKS = { A: 'link', STRONG: 'bold', EM: 'italic', S: 'strike', CODE: 'code' }
    // The words as they are drawn, each stretch with the marks around it.
    function drawn(words) {
      const all = [], walk = (node, kinds, href) => node.childNodes.forEach(x => {
        if (x.nodeType !== 3) return walk(x, MARKS[x.nodeName] ? [...kinds, MARKS[x.nodeName]] : kinds, x.nodeName === 'A' ? x.dataset.href : href)
        const last = all.at(-1), own = [x.data, kinds.join(), href]
        if (last && last[1] === own[1] && last[2] === own[2]) last[0] += x.data
        else if (x.data) all.push(own)
      })
      walk(words, [], '')
      return all
    }
    const asked = draft => ({ at: draft.page + ':' + draft.base, title: draft.title,
      blocks: draft.parts.map(p => [p.key, p.id ?? '', ...stored(p.text)]) })
    function showing(editor) {
      const blocks = [...editor.querySelectorAll('[data-page-block]')].map(b => [b.dataset.pageBlock, b.dataset.paragraph ?? '',
        b.dataset.blockKind.toLowerCase() + (b.querySelector('input')?.checked ?? ''),
        (b.dataset.level ?? 0) + (b.dataset.number ? ':' + b.dataset.number : ''), b.dataset.info ?? '', drawn(b.querySelector('[data-words]'))])
      // Words outside the blocks are in no draft.
      if (editor.querySelector('[data-page-text]')?.textContent === blocks.flatMap(b => b[5].map(x => x[0])).join(''))
        return { at: editor.dataset.page, title: editor.querySelector('[aria-label="Page title"]').value, blocks }
    }
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
    // The editor edited since the last save, and by draft what may still go out once he has left it.
    let edited, leftAs, effect
    const left = new Map()
    function leave(id, text) {
      left.delete(id)
      if (text) left.set(id, text)
    }
    function edit(field, editor = editorShown()) {
      if (!editor || (field && !editor.contains(field))) return
      edited = editor
      const id = editor.dataset.pageEditor
      // Once the edit has had its effect, or as soon as that is asked about: he may quit at once.
      effect = () => {
        effect = undefined
        if (edited === editor && editor.isConnected && editor.dataset.pageEditor === id) leave(leftAs = id, showing(editor))
      }
      setTimeout(() => effect?.(), 0)
    }
    const FIELDS = '[data-page-text],[aria-label="Page title"]'
    // A script's own command makes no `beforeinput`, though its cut looks like his.
    for (const type of ['beforeinput', 'paste', 'cut']) window.addEventListener(type, event => {
      if (event.isTrusted && event.target.closest?.(FIELDS)) edit(event.target)
    }, true)
    window.addEventListener('click', event => {
      if (event.isTrusted && event.target.closest?.('[data-box] input')) edit(event.target)
    }, true)
    // Undo, and the key that ticks a box.
    window.addEventListener('keydown', event => {
      if (event.isTrusted && (event.metaKey || event.ctrlKey) && (event.key?.toLowerCase() === 'z' || (event.key === 'Enter' && event.target.closest?.(FIELDS)))) edit()
    }, true)
    // His acts on words: the keys that make them bold, italic, struck through or code, a press on
    // the bar over what he selected, and Return in its field for a link.
    window.addEventListener('keydown', event => {
      if (!event.isTrusted || event.isComposing) return
      if (event.metaKey && event.shiftKey && !event.ctrlKey && !event.altKey && event.key?.toLowerCase() === 'j' && event.target.closest?.('[data-page-text]')) return discuss()
      const styles = event.metaKey && !event.ctrlKey && !event.altKey && (event.shiftKey ? 'sx' : 'bie').includes(event.key?.toLowerCase()) && event.target.closest?.('[data-page-text]')
      if (styles || (event.key === 'Enter' && event.target.closest?.('[data-page-editor] [data-format-bar] input'))) edit(event.target)
    }, true)
    // Discuss saves the Page he asks about, and gives one without a title its first. It is his act only where an edit
    // of his is still to be saved: on any other Page it would make a script's change his.
    const discuss = (editor = editorShown()) => { if (editor && (edited === editor || left.has(editor.dataset.pageEditor))) edit(undefined, editor) }
    // His acts on whole blocks: a choice from their menu, "+", the keys that move, nest or delete them, and a
    // handle let go somewhere else than it was taken. A press that only opens the menu is no edit.
    let taken
    window.addEventListener('click', event => {
      const button = event.isTrusted && event.target.closest?.('[data-format-bar] button:enabled:not([data-href],[data-comment],[aria-haspopup]), [data-block-menu] button:enabled, button[data-block-add]:enabled, dialog[data-module-menu] button[data-edits]:enabled')
      if (!button) return
      // The app's menu stands over the Page, outside its editor.
      const over = button.closest('dialog'), editor = !over ? editorShown() : document.querySelectorAll('dialog[open]').length === 1 ? editorOnScreen() : undefined
      if (button.matches('[data-discuss],[data-edits=kept]')) discuss(editor); else edit(over ? undefined : button, editor)
    }, true)
    window.addEventListener('pointerdown', event => {
      taken = event.isTrusted && event.target.closest?.('button[data-block-grip]') ? [event.clientX, event.clientY] : undefined
    }, true)
    window.addEventListener('pointerup', event => {
      if (taken && event.isTrusted && Math.hypot(event.clientX - taken[0], event.clientY - taken[1]) > 4) edit()
      taken = undefined
    }, true)
    window.addEventListener('keydown', event => {
      if (!event.isTrusted || event.isComposing) return
      const moves = /^Arrow(Up|Down)$/.test(event.key) && event.shiftKey && (event.metaKey || event.ctrlKey) && event.target.closest?.(FIELDS)
      const nests = event.key === 'Tab' && !event.metaKey && !event.ctrlKey && !event.altKey && event.target.closest?.('[data-page-text]')
      const deletes = ['Backspace', 'Delete'].includes(event.key) && event.target.closest?.('[data-page-text][data-picked]')
      if (moves || nests || deletes || (event.key === 'Enter' && document.querySelector('[data-page-editor] [data-block-menu]'))) edit(event.target)
    }, true)
    ipc.on('menu', (_, id) => { if (id === 'discuss') discuss(); else if (/^(undo|redo|turn:.*)$/.test(id)) edit() })

    async function send(draft, mine) {
      const editor = edited?.dataset.pageEditor === draft.id ? edited : undefined
      if (editor) { edited = undefined; left.delete(leftAs) }
      left.delete(draft.id)
      const said = await ipc.invoke('pages-save', draft, mine)
      let more = left.get(draft.id)
      if (said?.state === 'saved') {
        // An answer to an earlier save leaves the words sent with this one still to go.
        const sent = asked(draft), was = [said.version.title, said.version.paragraphs.map(p => stored(p.text))]
        if (!same(was, [sent.title, sent.blocks.map(b => b.slice(2))])) {
          edited ??= editor
          if (!more) leave(draft.id, more = sent)
        }
        // What is left now stands on the revision just saved.
        const ids = new Map(said.keys.map((key, i) => [key, said.version.paragraphs[i].id]))
        if (more) Object.assign(more, { at: said.version.page + ':' + said.version.revision, blocks: more.blocks.map(([key, , ...text]) => [key, ids.get(key) ?? '', ...text]) })
      } else if (said?.state !== 'conflict') {
        // The same words may be asked about again.
        edited ??= editor
        if (!more) leave(draft.id, asked(draft))
      } else if (said.joined) {
        // The desktop found that someone else's edit joins with his, which is then still to be saved:
        // as its editor shows it, or as the desktop joined it once he has left. When the two can't be
        // joined nothing more goes out until he has chosen.
        edited ??= editor
        if (!more) leave(draft.id, asked(said.joined))
      }
      return said
    }
    // Whether this is what his last edit left, on screen or since he went.
    function his(draft) {
      if (!draft?.parts) return false
      effect?.()
      const editor = editorOnScreen(), here = editor?.dataset.pageEditor === draft.id
      return same(asked(draft), here && edited === editor ? showing(editor) : left.get(draft.id))
    }
    // Six at once, and then one in ten seconds.
    const BURST = 6, EVERY = 10000
    let tokens = BURST, filled = 0
    function automatic(draft) {
      if (!his(draft)) return { state: 'unsent' }
      const now = performance.now()
      tokens = Math.min(BURST, tokens + (now - filled) / EVERY)
      filled = now
      if (tokens < 1) return { state: 'unsent', wait: Math.ceil((1 - tokens) * EVERY) }
      tokens--
    }
    // A Page moves only on a real press, or where a real drag let it go.
    let dropped = -Infinity
    window.addEventListener('drop', event => { if (event.isTrusted) dropped = performance.now() }, true)
    // A link opens from a real press on it, or on its address over it, once, and only where it says.
    let link
    window.addEventListener('click', event => {
      link = event.isTrusted ? event.target.closest?.('[data-page-text] a[data-href], [data-format-bar] button[data-href]:enabled')?.dataset.href : undefined
      setTimeout(() => { link = undefined }, 0)
    }, true)
    actions.pages = {
      arrange: (page, base, change) => navigator.userActivation.isActive || performance.now() - dropped < 1000
        ? ipc.invoke('pages-arrange', page, base, change) : Promise.resolve({ state: 'unavailable' }),
      place: (id, place) => ipc.invoke('pages-place', id, place),
      follow: address => {
        const pressed = link !== undefined && link === address
        link = undefined
        return pressed ? ipc.invoke('page-link', address) : Promise.resolve(false)
      },
      changed: fn => subscribe('pages-changed', fn),
      // Another revision was just joined into the text he is editing, which may go out as it now
      // shows once he has left it, too.
      joined: draft => {
        const editor = editorOnScreen()
        if (editor && editor === edited && editor.dataset.pageEditor === draft?.id && same(asked(draft), showing(editor))) leave(leftAs = draft.id, asked(draft))
      },
      list: () => ipc.invoke('pages-list'),
      latest: () => ipc.invoke('pages-latest'),
      read: (page, revision) => ipc.invoke('pages-read', page, revision),
      // The desktop knows a draft that was his to send when it was kept, and it still is.
      draft: async id => {
        const said = await ipc.invoke('pages-draft', id)
        if (said?.his && !left.has(id) && edited?.dataset.pageEditor !== id) leave(id, asked(said.draft))
        return said
      },
      keep: (draft, from) => ipc.invoke('pages-keep', draft, from, his(draft)),
      discard: (id, agreed) => ipc.invoke('pages-discard', id, agreed),
      useSaved: draft => ipc.invoke('pages-use-saved', draft),
      save: async (draft, mine = false) => {
        const permit = saving
        saving = undefined
        if (permit && permit.id === draft?.id && permit.mine === mine) return send(draft, mine)
        return (mine || !draft?.parts ? { state: 'unsent' } : automatic(draft)) ?? send(draft, false)
      },
    }
  }
  if (process.argv.includes('--layouts')) actions.layouts = {
    list: voyage => ipc.invoke('layouts-list', voyage),
    set: change => ipc.invoke('layouts-set', change),
  }
  contextBridge.exposeInMainWorld('offlineVoyage', {
    ...actions, buildPlan: true, operator: true, journal: process.argv.includes('--journal-view'),
    observe: () => ipc.invoke('operator-read'),
    refresh: () => ipc.invoke('operator-refresh'),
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
