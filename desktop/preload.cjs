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
let sending, settling = [], holding, chosen, kept = {}
function sends(event) {
  // Resolve and Reopen name their report, or all of a conversation's, and each goes once for each press of its button.
  if (event.type === 'click') {
    const [all, to] = event.isTrusted && event.target.closest?.('button[data-report-resolve]:enabled')?.dataset.reportResolve?.split(':') || ['']
    settling = all.split(',').filter(Boolean).map(n => n + ':' + to)
  }
  holds(event)
  if (event.type === 'change' || event.type === 'focusout') return
  if (!event.isTrusted || event.repeat || event.isComposing || (event.type === 'keydown' && event.key !== 'Enter')) return
  const key = event.type === 'keydown', note = document.querySelector('[data-note-mode] textarea')
  // In an open conversation on a Page, only Return in that field, or its own button.
  const answer = event.target.closest?.('[data-comment-box] form')?.querySelector('textarea[data-note-words]')
  const report = event.target.closest?.('dialog[data-panel]')?.querySelector('textarea[data-report-words]')
  const field = answer ? (key ? event.target === answer && !event.shiftKey : event.target.closest('button[data-comment-send]:enabled')) && answer
    : note ? (key ? !event.shiftKey : !note.parentElement.contains(event.target)) && note
    : report && (key ? event.target === report && (event.metaKey || event.ctrlKey) : event.target.closest('button[data-report-save]:enabled')) && report
  // A Return before the note's box is up sends it as soon as its picture is taken.
  sending = field && field.value.trim() ? { id: field.dataset.noteWords ?? field.dataset.reportWords, words: field.value, until: performance.now() + 2000 } : undefined
}
// How long resolved ones are kept, and in how much room, changes on a choice in its own row of Settings: when he
// picks it, or once he presses Return on it or leaves it. Each goes once, soon, and only as the number he chose.
// Less than the Engine keeps now deletes, so only Delete lets that through.
function holds(event) {
  const row = event.isTrusted && event.target.closest?.('.prefs [data-row^=notes]')?.dataset.row
  if (!row) return
  const select = event.target.closest('select'), button = event.type === 'click' && event.target.closest('button[data-cfg]:enabled')
  const allow = (value, deletes) => { holding = { row, value: Number(value), deletes, until: performance.now() + 2000 } }
  if (event.type === 'change' && select) chosen = { row, value: select.selectedOptions[0]?.dataset.holds }
  if (select && chosen?.row === row && (event.type === 'change' || event.type === 'focusout' || event.key === 'Enter' || event.key === 'Tab')) {
    allow(chosen.value, false)
    if (event.type !== 'change') chosen = undefined
  }
  if (button) { chosen = holding = undefined; if (['sure', 'back', 'undo'].includes(button.dataset.cfg)) allow(button.dataset.holds, button.dataset.cfg === 'sure') }
}
function sent(id, words) {
  const permit = sending
  sending = undefined
  return !!permit && permit.id === id && permit.words === words && performance.now() <= permit.until
}
if (process.argv.includes('--reports')) for (const type of ['keydown', 'click', 'change', 'focusout']) window.addEventListener(type, sends, true)
contextBridge.exposeInMainWorld('development', {
  ...(process.argv.includes('--updates') ? { updates: {
    read: () => ipc.invoke('updates-read'),
    act: (verb, argument) => ipc.invoke('updates-act', verb, argument),
    watch: (fn) => subscribe('updates-changed', fn),
  } } : {}),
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
  // How Home's blocks stand on each Ship, kept on this Mac. `sections` is what the Customize before it kept, only read.
  sections: { read: () => ipc.invoke('sections') },
  blocks: {
    read: () => ipc.invoke('blocks'),
    unread: () => ipc.invoke('blocks-unread'),
    save: text => ipc.invoke('blocks-save', text),
    changed: fn => subscribe('blocks-changed', fn),
  },
  // Where the blocks taken off each Voyage's page stood, kept on this Mac.
  away: {
    read: () => ipc.invoke('away'),
    save: text => ipc.invoke('away-save', text),
    changed: fn => subscribe('away-changed', fn),
  },
  // How the sidebar stands on each Ship, kept on this Mac.
  sidebar: {
    read: () => ipc.invoke('sidebar'),
    unread: () => ipc.invoke('sidebar-unread'),
    save: text => ipc.invoke('sidebar-save', text),
    changed: fn => subscribe('sidebar-changed', fn),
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
      const at = settling.indexOf(number + ':' + resolved), ok = at >= 0
      if (ok) settling.splice(at, 1)
      else settling = []
      return ok ? ipc.invoke('report-resolve', number, resolved) : Promise.resolve({ state: 'failed' })
    },
    keeping: () => ipc.invoke('report-keeping').then(now => kept = now),
    hold(what, value) {
      const permit = holding
      holding = undefined
      if (!permit || permit.row !== { age: 'notesAge', room: 'notesRoom' }[what] || permit.value !== value || performance.now() > permit.until ||
        !permit.deletes && !(value >= kept?.[what])) return Promise.resolve({ state: 'failed' })
      return ipc.invoke('report-hold', what, value)
    },
    list: () => ipc.invoke('report-list'),
    seen: () => ipc.invoke('report-seen'),
    see: all => ipc.invoke('report-see', all),
    show: number => ipc.invoke('report-show', number),
    changed: fn => subscribe('reports-changed', fn),
  } }),
  // Reads only: the Engine's records, how it is, and a crew member's session.
  deck: {
    records: voyage => ipc.invoke('deck-records', voyage),
    clean: message => ipc.invoke('deck-clean', message),
    engine: here => ipc.invoke('deck-engine', here),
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
