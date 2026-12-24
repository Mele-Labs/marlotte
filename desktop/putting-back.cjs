'use strict'
// The small window while marlotte-update puts a build or its data back, before Marlotte can open. There is nothing to press.
module.exports = ahead => {
  const title = ahead === 'back' ? 'Putting Marlotte back' : 'Finishing the update'
  const html = `<!doctype html><meta charset="utf-8"><title>${title}</title><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>:root{color-scheme:light dark}body{margin:0;height:100vh;display:grid;place-content:center;justify-items:center;gap:6px;font:13px system-ui,sans-serif;background:Canvas;color:CanvasText;cursor:default;user-select:none}
h1{font-size:15px;font-weight:600;margin:0}p{margin:0;opacity:.7}</style>
<h1 role="status">${title}…</h1><p>It opens by itself when it’s done.</p>`
  return { title, page: 'data:text/html;charset=utf-8,' + encodeURIComponent(html) }
}
