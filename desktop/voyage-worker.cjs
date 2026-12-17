// Fixed offline worker. Only the packaged source runs, never a user-supplied program.
// The external Node process receives a synthetic input and no Engine identifiers or tickets.
'use strict'
const [work, input] = process.argv.slice(2)
const rows = JSON.parse(input)
const file = (name, type, bytes) => ({ name, type, base64: Buffer.from(bytes).toString('base64') })
const trace = (name, records) => file(name, 'application/json', JSON.stringify(records))

if (work === 'source') {
  const pairs = rows.filter((r, i) => rows.some((s, j) => i !== j && r.title === s.title && r.id !== s.id))
  process.stdout.write(JSON.stringify([{
    title: 'Pages sharing a title', kind: 'source', files: [trace('references.json', pairs)]
  }]))
} else if (work === 'compare') {
  const labels = rows.map(r => ({ id: r.id, before: r.title, after: r.title + ' (' + r.source + ')' }))
  const html = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Page labels</title><link rel="stylesheet" href="style.css"><main><h1>Page labels</h1>' +
    '<label><input id="source" type="checkbox" checked> Show page source</label>' +
    '<ul id="pages" aria-live="polite"></ul></main><script src="app.js"></script></html>'
  const css = ':root{color-scheme:light dark}body{font:1rem/1.5 system-ui;margin:0}main{padding:1rem;max-width:40rem}' +
    'h1{font-size:1.25rem;margin:0 0 .8rem}label{display:block;padding:.5rem 0}input{width:1.1em;height:1.1em}' +
    'ul{list-style:none;padding:0}li{padding:.7rem 0;border-top:1px solid currentColor;overflow-wrap:anywhere}'
  const js = 'const labels=' + JSON.stringify(labels) + ';\n' +
    'const toggle=document.querySelector("#source");function paint(){' +
    'document.querySelector("#pages").replaceChildren(...labels.map(row=>{' +
    'const li=document.createElement("li");li.textContent=toggle.checked?row.after:row.before;return li}))}' +
    'toggle.addEventListener("change",paint);paint()'
  process.stdout.write(JSON.stringify([
    { title: 'Compare page labels', kind: 'interactive', files: [
      file('index.html', 'text/html', html), file('style.css', 'text/css', css), file('app.js', 'text/javascript', js)
    ] },
    { title: 'Before and after', kind: 'source', files: [trace('labels.json', labels)] },
    { title: 'Original label data', kind: 'label-snapshot', files: [
      file('labels.bin', 'application/octet-stream', Buffer.concat([Buffer.from([0, 255]), Buffer.from(JSON.stringify(labels))]))
    ] }
  ]))
} else {
  process.exitCode = 1
}
