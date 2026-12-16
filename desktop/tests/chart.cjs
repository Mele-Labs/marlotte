'use strict'
// scripts/heavy node --test desktop/tests/chart.cjs
const {test, after} = require('node:test')
const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const out = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'chart-test-'))
after(() => fs.rmSync(out, {recursive:true, force:true}))
execFileSync('tsc', ['--strict','--target','es2022','--module','commonjs','--skipLibCheck',
  '--outDir',out,'workspace/components/chart.ts'], {cwd:path.resolve(__dirname,'../..'),stdio:'inherit'})
const {chart} = require(path.join(out,'components/chart.js'))

const timing = {name:'Elapsed',unit:'ms',values:[0.0625,12.75]}
const sample = {title:'Run: 1 vs 2',labels:['Start','End'],series:[
  timing, {name:'Count',unit:'items',values:[3200,100]}, {name:'Errors',unit:'',values:[0,0]}
]}
const render = (changes={}, index=1) => chart(JSON.stringify({...sample,...changes}),index)
const one = changes => render({series:[{...timing,...changes}]})

test('each chart is a distinct native group with one initially visible series', () => {
  const html = render()
  assert(html.startsWith('<figure class="chart"><figcaption>Run: 1 vs 2</figcaption>'))
  assert.equal(html.match(/<details name="chart-1"/g).length,3)
  assert.equal(html.match(/ open>/g).length,1)
  assert(html.includes('<details name="chart-1" open><summary>Elapsed</summary>'))
  assert(!render({},2).includes('name="chart-1"'))
  assert.deepEqual([...html.matchAll(/<p>([^<]+)<\/p>/g)].map(m=>m[1]),
    ['Scale 0 to 12.75 ms','Scale 0 to 3200 items','Scale 0 to 1 (data maximum 0)'])
  const rows = [...html.matchAll(/<li><span>([^<]+)<\/span><meter min="0" max="([^"]+)" value="([^"]+)" aria-label="\1" aria-valuetext="([^"]+)"><\/meter><strong>\4<\/strong><\/li>/g)]
  assert.deepEqual(rows.map(m=>m.slice(1)), [
    ['Start','12.75','0.0625','0.0625 ms'],['End','12.75','12.75','12.75 ms'],
    ['Start','3200','3200','3200 items'],['End','3200','100','100 items'],
    ['Start','1','0','0'],['End','1','0','0']
  ])
})

test('text and attribute boundaries are inert', () => {
  const html = render({title:'A & B: "3"',labels:['" autofocus onfocus="x','☀'],
    series:[{name:'A & B',unit:'" & kg',values:[1,2]}]})
  assert(html.includes('<figcaption>A &amp; B: &quot;3&quot;</figcaption>'))
  assert(html.includes('aria-label="&quot; autofocus onfocus=&quot;x"'))
  assert(html.includes('aria-valuetext="1 &quot; &amp; kg"'))
  assert(!/<(?:script|img|iframe|a|input)\b|\s(?:href|src|onfocus|style)="/.test(html))
  for (const bad of ['<img src=x>', '</summary>', 'x\u0000', '\u202eabc', '   ', 2, null]) {
    assert.equal(render({title:bad}),null)
    assert.equal(render({labels:['a',bad]}),null)
    assert.equal(one({name:bad}),null)
    assert.equal(one({unit:bad}),null)
  }
})

test('strict shape and size, no partial charts or duplicate fields', () => {
  const source = JSON.stringify(sample)
  for (let i=0;i<source.length;i++) assert.equal(chart(source.slice(0,i),1),null)
  for (const index of [0,-1,1.2,NaN,Infinity,'1',2**53]) assert.equal(render({},index),null)
  for (const patch of [{extra:true},{labels:[]},{labels:['a']},{series:[]},
    {series:Array(9).fill(timing)},{labels:Array(33).fill('a')},{title:'A'.repeat(161)},
    {series:[timing,{...timing,values:[1]}]}]) assert.equal(render(patch),null)
  for (const patch of [{extra:1},{unit:undefined},{values:['1',2]},{values:[false,2]},
    {values:[null,2]},{values:[-1,2]},{unit:'x'.repeat(25)}]) assert.equal(one(patch),null)
  assert.equal(chart(' '.repeat(32768)+source,1),null)
  assert.equal(chart('{"title":"ignored",'+source.slice(1),1),null)
  assert.equal(chart(source.replace('"unit":','"unit":"bad","unit":'),1),null)
})

test('equivalent notation allowed, overflow, underflow and silent rounding refused', () => {
  const number = token => chart(JSON.stringify(sample).replace('0.0625',token),1)
  assert.equal(number('6250e-5'),render())
  assert(number('9007199254740991').includes('>9007199254740991 ms</strong>'))
  for (const token of ['-0','-1','1e999','1e-999','9007199254740992','0.10000000000000001'])
    assert.equal(number(token),null)
})

test('compare like units on the same scale and refuse ambiguous labels', () => {
  const series = [{name:'Before',unit:'ms',values:[3,6]}, {name:'After',unit:' ms ',values:[30,60]}]
  const html = render({series})
  assert.deepEqual([...html.matchAll(/max="([^"]+)"/g)].map(m=>m[1]), ['60','60','60','60'])
  assert.equal(render({series:[series[0],{...series[1],name:' Before '}]}),null)
  assert.equal(render({labels:['First pass','First  pass']}),null)
})
