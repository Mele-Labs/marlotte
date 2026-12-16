// Only the disposable Voyage stage provides this capability. The main process
// independently checks enrollment, sender, action, current head and evidence.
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
          action: button.dataset.journey || button.dataset.file,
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
      (buildPlan && permit.head !== String(head)) ||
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
    file: (op, attempt, manifest, index) => {
      if (buildPlan) throw Error('Unavailable')
      consumeClick(op, String(index), attempt, manifest)
      return ipc.invoke('voyage-file', op, attempt, manifest, index)
    },
    close: () => ipc.invoke('voyage-close'),
    changed: (fn) => subscribe('voyage-changed', fn),
    dismissed: (fn) => subscribe('voyage-dismissed', fn),
  })
}
