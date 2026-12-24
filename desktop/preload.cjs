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
// A note or a report goes out on his own press, once, with the words its box held then: Return, a press
// on something else, or the report's button. A script in the page can still change what a box holds
// before he presses, as it can on a Page.
let sending, settling, holding
function sends(event) {
  // Resolve and Reopen name their report, and each goes once for each press of its button.
  if (event.type === 'click') settling = event.isTrusted ? event.target.closest?.('button[data-report-resolve]:enabled')?.dataset.reportResolve : undefined
  // How long answered ones are kept changes on a choice in its own row of Settings, once for each.
  if (event.type !== 'keydown') holding = event.isTrusted && event.target.closest?.(event.type === 'change' ? 'select' : 'button[data-cfg]') ? event.target.closest('.prefs [data-row^=notes]')?.dataset.row : undefined
  if (event.type === 'change') return
  if (!event.isTrusted || event.repeat || event.isComposing || (event.type === 'keydown' && event.key !== 'Enter')) return
  const key = event.type === 'keydown', note = document.querySelector('[data-note-mode] textarea')
  const report = event.target.closest?.('dialog[data-panel]')?.querySelector('textarea[data-report-words]')
  const field = note ? (key ? !event.shiftKey : !note.parentElement.contains(event.target)) && note
    : report && (key ? event.target === report && (event.metaKey || event.ctrlKey) : event.target.closest('button[data-report-save]:enabled')) && report
  // A Return before the note's box is up sends it as soon as its picture is taken.
  sending = field && field.value.trim() ? { id: field.dataset.noteWords ?? field.dataset.reportWords, words: field.value, until: performance.now() + 2000 } : undefined
}
function sent(id, words) {
  const permit = sending
  sending = undefined
  return !!permit && permit.id === id && permit.words === words && performance.now() <= permit.until
}
if (process.argv.includes('--reports')) for (const type of ['keydown', 'click', 'change']) window.addEventListener(type, sends, true)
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
  // How Customize shows each Ship's sections, kept on this Mac.
  sections: {
    read: () => ipc.invoke('sections'),
    save: text => ipc.invoke('sections-save', text),
    changed: fn => subscribe('sections-changed', fn),
  },
  // The owner's notes and reports, which the Engine keeps.
  ...(process.argv.includes('--reports') && { reports: {
    start: (place, id) => ipc.invoke('report-start', place, id),
    save: report => sent(report?.id, report?.words) ? ipc.invoke('report-save', report) : Promise.resolve({ state: 'failed' }),
    picture: id => ipc.invoke('report-picture', id),
    note: (id, words, place) => sent(id, words) ? ipc.invoke('report-note', id, words, place) : Promise.resolve({ state: 'failed' }),
    // Unsent words, kept on this Mac. Neither sends anything, so neither needs a press.
    drafts: () => ipc.invoke('report-drafts'),
    keep: all => ipc.invoke('report-keep', all),
    resolve(number, resolved) {
      const ok = settling === number + ':' + resolved
      settling = undefined
      return ok ? ipc.invoke('report-resolve', number, resolved) : Promise.resolve({ state: 'failed' })
    },
    keeping: () => ipc.invoke('report-keeping'),
    hold(what, value) {
      const row = { age: 'notesAge', room: 'notesRoom' }[what]
      if (!row || holding !== row) return Promise.resolve({ state: 'failed' })
      holding = undefined
      return ipc.invoke('report-hold', what, value)
    },
    list: () => ipc.invoke('report-list'),
    show: number => ipc.invoke('report-show', number),
    changed: fn => subscribe('reports-changed', fn),
  } }),
  // Reads only: the Engine's records, how it is, and a crew member's session.
  deck: {
    records: voyage => ipc.invoke('deck-records', voyage),
    engine: () => ipc.invoke('deck-engine'),
    sessions: () => ipc.invoke('deck-sessions'),
    session: (role, span) => ipc.invoke('deck-session', role, span),
    entry: (role, at) => ipc.invoke('deck-entry', role, at),
  },
  // How wide the conversation beside a Page is, kept on this Mac.
  beside: {
    read: () => ipc.invoke('beside'),
    save: width => ipc.invoke('beside-save', width),
    changed: fn => subscribe('beside-changed', fn),
  },
})
