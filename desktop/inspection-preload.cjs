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
    // A quiz answer goes out from a trusted press of its button, or ⌘↵ in the quiz, once.
    let quizPress = false
    const quizPressed = ok => {
      quizPress = ok
      setTimeout(() => { quizPress = false }, 0)
    }
    window.addEventListener('click', event => { if (event.isTrusted) quizPressed(!!event.target.closest?.('button[data-quiz-press]:enabled')) }, true)
    window.addEventListener('keydown', event => {
      if (event.isTrusted && !event.repeat && event.key === 'Enter' && event.metaKey) quizPressed(!!event.target.closest?.('[data-quiz]'))
    }, true)
    actions.quiz = request => {
      const ok = quizPress
      quizPress = false
      return ok && request && typeof request === 'object' ? ipc.invoke('quiz-act', request) : Promise.resolve(false)
    }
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
    // A save goes out only from a trusted press of that draft's own button, or
    // ⌘S for the one Page on screen, once. Reads and drafts on this Mac need no press.
    let saving
    const press = permit => {
      saving = permit
      setTimeout(() => { if (saving === permit) saving = undefined }, 0)
    }
    window.addEventListener('click', event => {
      const button = event.isTrusted && event.target.closest?.('button[data-page-save]:enabled')
      press(button ? { id: button.dataset.pageSave, mine: button.dataset.mine === 'true' } : undefined)
    }, true)
    // From outside an editor, the only one shown, with no dialog over it.
    const editorShown = () => {
      if (document.querySelector('dialog[open]')) return
      const shown = [...document.querySelectorAll('[data-page-editor]')].filter(el =>
        el.isConnected && !el.closest('[inert],[hidden]') && el.checkVisibility({ visibilityProperty: true }))
      return shown.length === 1 ? shown[0] : undefined
    }
    window.addEventListener('keydown', event => {
      const wanted = event.isTrusted && !event.repeat && event.key?.toLowerCase() === 's' && (event.metaKey || event.ctrlKey) &&
        !event.shiftKey && !event.altKey
      const editor = wanted && (event.target.closest?.('[data-page-editor]') || editorShown())
      press(editor ? { id: editor.dataset.pageEditor, mine: false } : undefined)
    }, true)
    actions.pages = {
      list: () => ipc.invoke('pages-list'),
      read: (page, revision) => ipc.invoke('pages-read', page, revision),
      draft: id => ipc.invoke('pages-draft', id),
      keep: draft => ipc.invoke('pages-keep', draft),
      discard: (id, agreed) => ipc.invoke('pages-discard', id, agreed),
      useSaved: draft => ipc.invoke('pages-use-saved', draft),
      save: (draft, mine = false) => {
        const permit = saving
        saving = undefined
        return permit && permit.id === draft?.id && permit.mine === mine
          ? ipc.invoke('pages-save', draft, mine) : Promise.resolve({ state: 'unsent' })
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
