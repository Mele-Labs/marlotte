'use strict'
// docs/crew/repeatable.md. Inspect both the host attributes and decoded frame.
// No Electron, browser, provider or remote resource is needed.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const { crc32, deflateSync } = require('node:zlib')
const root = path.resolve(__dirname,'../..')
const out = fs.mkdtempSync(path.join(tmpdir(),'rich-test-'))
execFileSync('tsc',['--strict','--target','es2022','--module','commonjs','--skipLibCheck',
  '--outDir',out,'workspace/components/rich.ts'],{cwd:root,stdio:'inherit'})
const { richHTML } = require(path.join(out,'components/rich.js'))
const { reportStyle } = require(path.join(out,'components/report-style.js'))
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#39;')
function frame(source,label='Review') {
  const html = richHTML(source,label)
  const prefix = '<iframe data-rich-evidence title="' + escape(label) +
    '" sandbox="" referrerpolicy="no-referrer" srcdoc="'
  assert(html.startsWith(prefix),'Inspect iframe sandbox, escaped title and fallback')
  const encoded = html.slice(prefix.length).split('"></iframe>')[0]
  assert(!/[<>"]/.test(encoded),'Markup escaped the host attribute')
  const page = encoded.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"')
    .replaceAll('&#39;',"'").replaceAll('&amp;','&')
  assert(page.includes("default-src 'none'; base-uri 'none'; form-action 'none'; img-src data:"))
  const hash = require('node:crypto').createHash('sha256').update(reportStyle).digest('base64')
  assert(page.includes("style-src 'sha256-"+hash+"'"))
  assert(page.includes('<style>'+reportStyle+'</style>'))
  const unstyled = page.replace('<style>'+reportStyle+'</style>', '')
  assert(!/<(?:script|iframe|a\b|base|form|svg|object|link|style)|\son\w+=/i.test(unstyled))
  return page
}
function fallback(source) {
  const html = richHTML(source,'Review')
  assert(!/<(?:iframe|a\b|img|svg|script|style|form|meta)/i.test(html),'Active fallback')
  assert(html.includes('<p>') && html.includes('View source'))
  assert(html.includes('<code>'+escape(source)+'</code>'),'Original source was lost')
}
test('actual operator wrapper, checklist and escaped label', () => {
  const turn = fs.readFileSync(path.join(root,'scripts/crewlib/turn.py'),'utf8')
  const template = /document = f"""([\s\S]*?)"""/.exec(turn)[1]
  const source = template.replace(/\{(\w+)\}/g,(_,k)=>k==='binding'?'a'.repeat(64):'startup')
  const page = frame(source,'Review"><script>bad()</script>')
  assert(page.includes('<details open><summary>Verification checklist</summary>'))
  assert(page.includes('<wbr>'))
  fallback(source.replace('<head>', '<head><meta http-equiv="refresh" content="0;url=https://invalid">'))
})
test('passive structure and inert entities', () => {
  const input = '<h2>Plan</h2><table><tr><td>ok</td></tr></table><pre>&lt;script&gt; &amp; text</pre>'
  assert(frame(input).includes(input))
})
test('no partial preview for navigation, events, remote loads or malformed markup', () => {
  for (const part of ['<a href="javascript:alert(1)">go</a>','<iframe srcdoc="x"></iframe>',
    '<img src="https://invalid" alt="x">','<img src="file:///x" alt="x">',
    '<base href="//invalid">','<style>@import "https://invalid"</style>',
    '<summary onclick="alert(1)">Click</summary>', '<p id="host">x</p>',
    '<form></form>','<svg onload="x"></svg>','<math><mtext>x</mtext></math>',
    '<script>parent.postMessage(1,"*")</script>','<!-- hidden -->','<p>partial',
    '</iframe></details><button data-do="stop">stop</button>','<p><em>x</p></em>'])
    fallback('<p>Before</p>'+part+'<p>After</p>')
  for (const source of ['', '# Draft\n[link](https://invalid)', '~~~html\n<p>raw</p>\n~~~',
    '<p>'+'x'.repeat(262144)+'</p>', '<em>'.repeat(33)+'x'+'</em>'.repeat(33)]) fallback(source)
})

function chunk(type, data) {
  const out = Buffer.alloc(12+data.length)
  out.writeUInt32BE(data.length)
  out.write(type,4)
  data.copy(out,8)
  out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4)
  return out
}
function image(width=1, extra=Buffer.alloc(0), data=deflateSync(Buffer.from([0,10,20,30,255]))) {
  const header = Buffer.from('00000001000000010806000000','hex')
  header.writeUInt32BE(width)
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),extra,
    chunk('IDAT',data),chunk('IEND',Buffer.alloc(0))])
}
test('PNG size, static chunk allowlist, integrity and canonical encoding', () => {
  const uri = b => 'data:image/png;base64,'+b.toString('base64')
  const good = uri(image())
  assert(frame(good).includes(good))
  const img = '<img src="'+good+'" alt="Sample">'
  assert(frame('<figure>'+img+'</figure>').includes(img))
  const bad = image()
  bad[44] ^= 1
  for (const input of [uri(bad),uri(image(1,Buffer.alloc(0),Buffer.from('<svg onload="bad">'))),uri(image(0)),uri(image(1025)),uri(image(1,chunk('acTL',Buffer.alloc(8)))),
    uri(Buffer.concat([image(),Buffer.from('hidden')])),uri(Buffer.from('<svg/>')),
    good.replace('png','svg+xml'), good+'=', img.repeat(5), img.replace(' alt=', ' onerror=')])
    fallback(input)
})

const panel = (title, body) => '<details name="compare"><summary>'+title+'</summary>'+body+'</details>'
const check = task => '<label><input type="checkbox"> '+task+'</label>'

test('comparison group and named local checkboxes stay inside the empty sandbox', () => {
  const first = panel('Before &amp; after','<ul><li>'+check('Read the report')+'</li></ul>')
  const second = panel('Option B','<p>'+check('Inspect &lt;code&gt;')+'</p>')
  const source = '<main>'+first+second+'<details open><summary>Notes</summary>Text</details></main>'
  const page = frame(source)
  assert(page.includes(first.replace('"compare">','"compare" open>')+second))
  assert.equal(page.match(/<details name="compare" open>/g).length,1)
  assert.equal(page.match(/<label><input type="checkbox"> /g).length,2)
  assert(page.includes('reset when it reloads'))
  assert(page.includes('<details open><summary>Notes</summary>'))
  assert(!/<input[^>]+(?:checked|name=|id=|form=)|<button|<textarea/.test(page))
  assert.equal(richHTML(source,'Review'),richHTML(source,'Review'))
  assert(!richHTML(source,'Review').includes('<input'), 'Control escaped into host markup')
})

test('reject active attributes, misleading controls and nested comparisons as a whole', () => {
  const bad = [
    '<input type="checkbox">', check('  '), check('x'.repeat(513)),
    check('Run').replace('checkbox','submit'), check('Run').replace('checkbox','file'),
    check('Run').replace('checkbox">','checkbox" checked>'),
    check('Run').replace('checkbox">','checkbox" formaction="https://invalid">'),
    check('Run').replace('<label>', '<label for="host">'),
    check('Run').replace('checkbox">','checkbox" onchange="alert(1)">'),
    check(check('Run')), '<summary>'+check('Run')+'</summary>',
    '<code>'+check('Run')+'</code>', panel('A',panel('B','hidden')),
    panel('','text'), panel('A','<summary>Second</summary>'),
    panel('A','text').replace('compare','elsewhere'),
    panel('A','text').replace('compare"','compare" ontoggle="alert(1)"'),
    panel('A','text').repeat(17), check('Read').repeat(65),
    '<details name="compare">No title</details>', '<style>input{display:none}</style>',
  ]
  for (const item of bad) fallback('<main><p>Keep this too</p>'+item+'</main>')
  assert(frame(check('&lt;script&gt;')).includes('&lt;script&gt;'))
})

test('charts stay separate, show source, and refuse unsupported context without losing text', () => {
  const spec = {title:'Two checks',labels:['One','Two'],series:[{name:'Duration',unit:'s',values:[0,2]}]}
  const mark = '<chart>'+JSON.stringify(spec)+'</chart>'
  const page = frame(mark+mark)
  for (const id of [1,2]) assert(page.includes('name="chart-'+id+'" open'))
  assert.equal(page.split('<meter ').length-1,4)
  assert(richHTML(mark,'Review').includes('<code>'+escape(mark)+'</code>'))
  for (const body of [mark.repeat(3),'<pre>'+mark+'</pre>','<p>'+mark+'</p>',
    '<summary>'+mark+'</summary>',mark.replace('<chart>','<chart onclick="bad()">'),
    mark.slice(0,-1),mark.replace('Two checks','<object>'),mark.replace('[0,2]','[1]')])
    fallback('<main><p>Before</p>'+body+'<p>After</p></main>')
})

test('repeated labels cannot expand two small charts beyond the preview budget', () => {
  const labels = Array.from({length:32},(_,i)=>'"'.repeat(78)+i)
  const series = Array.from({length:8},(_,i)=>({name:'Batch '+i,unit:'ms',values:labels.map(()=>2)}))
  const mark = '<chart>'+JSON.stringify({title:'Limits',labels,series})+'</chart>'
  assert(frame(mark).includes('<meter'))
  fallback(mark+mark)
})
