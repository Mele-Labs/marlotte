// What the page may do with the one list (attention.cjs). preload-source.cjs puts this before inspection-preload.cjs.
// `press` is what the page may open next, as after a real press on it.
function attentionActions(ipc, subscribe, press) {
  let allowing
  window.addEventListener('click', event => {
    allowing = !!(event.isTrusted && event.target.closest?.('button[data-allow-notifications]:enabled'))
    setTimeout(() => { allowing = false }, 0)
  }, true)
  return {
    read: () => ipc.invoke('attention-read'),
    saw: ids => ipc.invoke('attention-saw', ids),
    set: next => ipc.invoke('attention-set', next),
    stayed: () => ipc.invoke('attention-stayed'),
    allow: () => { const ok = allowing; allowing = false; return ok ? ipc.invoke('attention-allow') : Promise.resolve(false) },
    changed: fn => subscribe('attention-changed', fn),
    // Main sends this for a real press on a Mac notification, so its Voyage may be opened, once.
    opened: fn => subscribe('attention-open', need => {
      if (need.voyage) { press('choose:' + need.voyage); setTimeout(() => press(undefined), 0) }
      fn(need)
    }),
  }
}
