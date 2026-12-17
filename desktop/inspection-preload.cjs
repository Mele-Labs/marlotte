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
      const button = event.isTrusted && event.target.closest?.('button[data-voyage-row]:enabled, button[data-sitting]:enabled')
      pressed = button ? (button.dataset.sitting ? 'act:' + button.dataset.sitting : 'choose:' + button.dataset.slug) : undefined
      setTimeout(() => { pressed = undefined }, 0)
    }, true)
    const consume = permit => {
      const ok = pressed === permit
      pressed = undefined
      return ok
    }
    actions.choose = slug => consume('choose:' + slug) ? ipc.invoke('journal-choose', slug) : Promise.resolve(false)
    actions.answer = request => request && typeof request === 'object' && consume('act:' + request.target)
      ? ipc.invoke('sitting-act', request) : Promise.resolve(false)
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
