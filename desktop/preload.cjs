const { contextBridge, ipcRenderer: ipc } = require('electron')
// Keep gesture evidence in the isolated preload. Persisted drafts and
// renderer IPC calls alone cannot authorize an attended release.
const single = process.argv.includes('--single-exchange')
let intent
function register(event) {
  if (!event.isTrusted || event.repeat || event.isComposing) return
  const editor = document.querySelector('.page .composer textarea')
  if (!editor || editor.closest('.page').hidden) return
  const action = event.type === 'click'
    ? event.target.closest('button[data-do]:enabled')?.dataset.do
    : event.target === editor && event.key === 'Enter' && !event.shiftKey ? 'send-turn' : ''
  if (action === 'send-turn' || action === 'stop-turn')
    intent = { action, text: editor.value, until: performance.now()+3000 }
}
if (single) {
  window.addEventListener('keydown', register, true)
  window.addEventListener('click', register, true)
}
function consume(action, text) {
  const saved = intent
  intent = undefined
  return !single || (saved?.action === action && performance.now() <= saved.until &&
    (text === undefined || text === saved.text))
}
function subscribe(name, fn) {
  const listener = (_, data) => fn(data)
  ipc.on(name, listener)
  return () => ipc.removeListener(name, listener)
}
contextBridge.exposeInMainWorld('development', {
  read: () => ipc.invoke('preferences'),
  commit: (base, edit) => ipc.invoke('commit', base, edit),
  subscribe: (fn) => subscribe('changed', fn),
  draft: () => ipc.invoke('draft'),
  displayed: () => ipc.invoke('displayed'),
  save: (state, capture) => capture !== undefined && !consume('send-turn',capture)
    ? Promise.reject(Error('gesture')) : ipc.invoke('save', state, capture),
  follow: (fn) => subscribe('saved', fn),
  menu: (fn) => subscribe('menu', fn),
  history: () => ipc.invoke('turn-history'),
  readTurn: () => ipc.invoke('turn-read'),
  submit: (text, revision) => ipc.invoke('turn-send', text, revision),
  interrupt: (attempt) => !consume('stop-turn') ? Promise.reject(Error('gesture')) : ipc.invoke('turn-stop', attempt),
  observe: (fn) => subscribe('turn-changed', fn),
  ready: () => ipc.send('ready'),
  // How wide the conversation beside a Page is, kept on this Mac.
  beside: {
    read: () => ipc.invoke('beside'),
    save: width => ipc.invoke('beside-save', width),
    changed: fn => subscribe('beside-changed', fn),
  },
})
