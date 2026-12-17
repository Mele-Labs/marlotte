const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { run } = require('./run.cjs')
const { actions, firstPass } = require('./actions.cjs')
const { inspect } = require('./web.cjs')
const { library, sidecar, sha } = require('./components.cjs')
const { evidence } = require('./actions.cjs')

// docs/crew/repeatable.md: preserve each case and confirm the suggested change
// removes the intended signal without hiding an independent catalogue gap.
test('find the source, recheck a copy, bind a PNG to the correct measurements', async t => {
  const root = fs.mkdtempSync(join(tmpdir(), 'ux-actions-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const original = join(__dirname, 'toggle.html')
  const out = join(root, 'before')
  const read = dir => JSON.parse(fs.readFileSync(join(dir, 'actions.json')))
  await run(out, original)
  const packet = read(out)
  const first = firstPass(packet)
  const contrast = first.find(i => i.rule === 'contrast')
  const gap = first.find(i => i.rule === 'unmapped')
  assert.equal(contrast.count, 8)
  assert.equal(contrast.colors.color, '#808080')
  assert.equal(contrast.matched[0].selector, 'inline')
  assert.match(contrast.next, /removing the inline color/)
  assert.equal(gap.component.id, 'custom-notice-toggle')
  const source = fs.readFileSync(original, 'utf8')
  const lines = source.split('\n')
  assert(lines[gap.markup.line - 1].includes(gap.component.id))
  assert(lines[contrast.markup.line - 1].slice(contrast.markup.column - 1).startsWith('<p style="color:#808080">'))
  assert.equal(packet.items.flatMap(i => i.locations).filter(l => l.pin).length, 32)
  const fixed = join(root, 'changed.html')
  fs.writeFileSync(fixed, source.replace(' style="color:#808080"', ''))
  const after = join(root, 'after')
  await run(after, fixed)
  assert(!read(after).items.some(i => i.rule === 'contrast'))
  assert(read(after).items.some(i => i.rule === 'unmapped'))
  const paired = join(root, 'paired')
  const base = join(out, 'page-midnight-1024')
  await run(paired, base + '.png', '--map', base + '.json')
  assert(read(paired).items.some(i => i.declared === 'toggle.html:' + gap.markup.line + ':1'))
  await assert.rejects(run(join(root, 'wrong'), base + '.png', '--map',
    join(out, 'page-fieldnotes-1024.json')), /do not match/)
})

test('pixel hints stay uncertain, mapped claims retain their board number', () => {
  const bytes = Buffer.from('fixture')
  const pins = sidecar({sha256: sha(bytes), regions: [
    { rect: [0,0,30,10], candidate: 'nav-row', code: 'Nav.ts:42' },
    { rect: [1,2,30,10], kind: 'review', label: 'Spacing', note: 'Check the edge.' },
  ]}, bytes, library())
  const packet = actions({cases:[{id:'screen', annotations:pins, findings:[]}]})
  assert.equal(packet.items[0].declared, 'Nav.ts:42')
  assert.equal(packet.items[0].markup, undefined)
  assert.equal(packet.items[1].locations[0].pin, 2)
})

test('failures take priority, including issues outside the board', () => {
  const data = { viewport:[360,900], overflow:0, language:true,
    boxes:[{ at:'button', rect:[1,901,10,10], control:true, origin:'Panel.ts:9' }], unnamed:['button'] }
  const result = inspect(data, library())
  evidence(result, data, library())
  const first = firstPass(actions({cases:[{id:'test', ...result}]}))
  assert.equal(first[0].rule, 'accessible-name')
  assert.equal(first[0].declared, 'Panel.ts:9')
  assert.equal(first[0].first.pin, undefined)
  assert.equal(first[1].minimumPx, 24)
})

test('a Ship remedy needs one exact declaration and does not travel across profiles', () => {
  const lib = library()
  const { selector, property, value } = lib.remedies[0]
  function match(profile, actual) {
    const result = { findings: [{ rule: 'ui-mono', at: 'span' }] }
    const refs = new Map([['span', { matched: [{ selector, property, value: actual }] }]])
    evidence(result, { boxes: [] }, profile, refs)
    return result.findings[0].evidence.suggestion
  }
  assert.equal(match(lib, value).to, 'font-variant-numeric: tabular-nums;')
  assert.equal(match(lib, 'inherit'), undefined)
  assert.equal(match(library(join(__dirname, 'orchard.json')), value), undefined)
  const { validate } = require('./profile.cjs')
  const other = JSON.parse(fs.readFileSync(join(__dirname, 'orchard.json')))
  assert.throws(() => validate({ ...other, remedies: [...lib.remedies, ...lib.remedies] }), /duplicate remedy/)
})
