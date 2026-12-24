// What the page may do with the one list (attention.cjs). preload-source.cjs puts this before inspection-preload.cjs.
// `press` is what the page may open next, as after a real press on it.
function attentionActions(ipc, subscribe, press) {
  const allowed = pressOf('button[data-allow-notifications]:enabled')
  return {
    read: () => ipc.invoke('attention-read'),
    saw: ids => ipc.invoke('attention-saw', ids),
    set: next => ipc.invoke('attention-set', next),
    stayed: () => ipc.invoke('attention-stayed'),
    allow: () => allowed() ? ipc.invoke('attention-allow') : Promise.resolve(false),
    changed: fn => subscribe('attention-changed', fn),
    // Main sends this for a real press on a Mac notification, so its Voyage may be opened, once.
    opened: fn => subscribe('attention-open', need => {
      if (need.voyage) { press('choose:' + need.voyage); setTimeout(() => press(undefined), 0) }
      fn(need)
    }),
  }
}
// Whether the owner has just pressed one of these buttons themselves. Each press answers yes once.
function pressOf(buttons) {
  let on = false
  window.addEventListener('click', event => {
    on = !!(event.isTrusted && event.target.closest?.(buttons))
    setTimeout(() => { on = false }, 0)
  }, true)
  return () => { const ok = on; on = false; return ok }
}
