// Builds this folder's index.html: the app's own renderer from workspace/, with these blocks added and an
// invented Engine in place of the real one. Nothing in workspace/ is changed.
//   node docs/design/page-blocks/prototype/build.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const here = import.meta.dirname, out = path.join(here, 'index.html')
process.chdir(path.join(here, '../../../../workspace'))
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-blocks-')), mine = fs.readdirSync(path.join(here, 'src')).filter(f => f.endsWith('.ts'))
// The build names each file the desktop may hold, so the new ones are named to it here.
const guard = fs.readFileSync('tools/guard.mjs', 'utf8'), known = "'browser/palette.ts'"
if (guard.split(known).length !== 2) throw Error('tools/guard.mjs no longer lists ' + known)
fs.writeFileSync(path.join(dir, 'guard.mjs'), guard.replace(known, [known, ...mine.map(f => `'browser/${f}'`)].join()))
const { inputs, bundle, styles } = await import(pathToFileURL(path.join(dir, 'guard.mjs')))
const src = new Map(inputs().map(p => [p, fs.readFileSync(p)]))
for (const f of mine) src.set('browser/' + f, fs.readFileSync(path.join(here, 'src', f)))

// Where the app would call the blocks. Each must be found once, so a changed app fails here.
const edits = {
  'components/module-menu.ts': [["export { icon, type Icon } from '../design/ui'", "export { escape, icon, type Icon } from '../design/ui'"]],
  // A paragraph that holds a block reads as one with no words of its own.
  'model/page-text.ts': [
    ['type Opens =', "const BLOCK = /^(?:(`{3,})[^`\\n ]* marlotte:(?:file|check)\\/[^`\\n]*\\n[^]*\\1|\\[(?:\\\\[^]|[^\\\\[\\]])+\\]\\(marlotte:decision\\/[^\\s()]*\\))$/\ntype Opens ="],
    ['text === DIVIDER || !!codeIn(text)', 'text === DIVIDER || BLOCK.test(text) || !!codeIn(text)'],
    ["  const code = codeIn(source), plain = { marks: [], done: false, level: 0, number: 1 }", "  const code = codeIn(source), plain = { marks: [], done: false, level: 0, number: 1 }\n  if (BLOCK.test(source)) return { ...plain, kind: 'divider', text: '', info: source }"],
    ["if (kind === 'divider') return DIVIDER", "if (kind === 'divider') return block.info || DIVIDER"],
  ],
  'model/page.ts': [["kind === 'divider' ? { text: '', marks: [] }", "kind === 'divider' ? { text: '', marks: [], ...(info ? { info } : {}) }"]],
  'browser/page-writer.ts': [
    ['const labels: Record', "import { blocks as embeds, type Editor } from './blocks-port'\nimport { readBlock } from './blocks-source'\nconst labels: Record"],
    // A block copied here, or as Markdown from anywhere, comes back as that block.
    ["whole(r.number ?? 1, 999) && /^[^`\\n\\0]{0,99}$/.test(r.info ?? '')", "whole(r.number ?? 1, 999) && (/^[^`\\n\\0]{0,99}$/.test(r.info ?? '') || !!readBlock(r.info!))"],
    ["      rows.push({ kind: 'code', text: inside", "      const block = all.slice(i, ends + 1).join('\\n')\n      if (readBlock(block)) rows.push({ kind: 'divider', text: '', info: block })\n      else rows.push({ kind: 'code', text: inside"],
    ["  function read(line: string): Row {\n", "  function read(line: string): Row {\n    if (readBlock(line)) return { kind: 'divider', text: '', info: line }\n"],
    ["act: () => choose(kind) }))", "act: () => choose(kind) })).concat(embeds.items(word).map((x): Item => ({ name: x.name, icon: x.icon, hint: x.hint, head: !word && x.group ? 'From the Ship' : undefined, act: () => spot(x.run) })))"],
    ['  function choose(kind: BlockKind) {', `  // The typed "/" and its word go, and what was chosen is asked for from there.
  function spot(run: (key: string) => void) {
    const { key, mark } = slash!, before = place()!, b = now().blocks[index(now(), key)], own = joinRich(cutRich(b, 0, mark), cutRich(b, before.focus.at))
    shut()
    if (own.text !== b.text) shape(changeBlock(now(), key, b.kind, own), before, caret(key, mark))
    run(key)
  }
  const embedded: Editor = {
    embed(key, info) {
      let doc = now()
      const i = index(doc, key), b = doc.blocks[i], before = place() ?? left ?? caret(key, 0)
      if (b.kind !== 'paragraph' || b.text.trim()) { doc = insertBlock(doc, i + 1, 'paragraph'); key = doc.blocks[i + 1].key }
      divide(doc, key, before, false, info)
      return key
    },
    set(key, info, joins = false) {
      if (index(now(), key) < 0) return
      const at = place() ?? left ?? caret(key, 0)
      change(changeBlock(now(), key, 'divider', '', undefined, undefined, undefined, info), at, at, joins)
      run = undefined
      draw()
    },
    drop(key) { const i = index(now(), key); if (i >= 0) drop([i, i]) },
    focus: () => focus(),
  }
  function choose(kind: BlockKind) {`],
    ['function divide(doc: PageDocument, key: string, before: Place, joins = false) {', "function divide(doc: PageDocument, key: string, before: Place, joins = false, info = '') {"],
    ["doc = changeBlock(doc, key, 'divider', '')\n", "doc = changeBlock(doc, key, 'divider', '', undefined, undefined, undefined, info)\n"],
    // An address or a path alone on its line: first the words, then the block, so ⌘Z gives the words back.
    ["(copied || raw) && put(copied ? words(copied[0]) : readWords(raw), before, 'paste')", `(() => {
      if (!copied && !raw) return
      put(copied ? words(copied[0]) : readWords(raw), before, 'paste')
      const block = now().blocks[index(now(), key)], info = raw.trim() && block?.kind === 'paragraph' && block.text.trim() === raw.trim() ? embeds.pasted(raw) : undefined
      if (info) divide(now(), key, place() ?? caret(key, 0), false, info)
    })()`],
    ["      { name: 'Duplicate', act: act(() => copyBelow(all)) },", "      ...embeds.does(picked.length === 1 ? picked[0].info : undefined, key).map((x): Item => ({ name: x.name, act: act(x.run) })),\n      { name: 'Duplicate', act: act(() => copyBelow(all)), head: picked.length === 1 && embeds.does(picked[0].info, key).length ? '' : undefined },"],
    ['  return { title, body, tools, busy,', '  return { embedded, title, body, tools, busy,'],
  ],
  'browser/page-drafts.ts': [
    ["import { emptyPlace }", "import { blocks } from './blocks-port'\nimport './blocks-page'\nimport { emptyPlace }"],
    ['      box.append(title, body, tools, foot)\n      pane.replaceChildren(box)', '      box.append(title, body, tools, foot)\n      pane.replaceChildren(box)\n      blocks.page(box, body, own.embedded)'],
  ],
}
for (const [file, all] of Object.entries(edits)) {
  let text = src.get(file).toString()
  for (const [from, to] of all) {
    if (text.split(from).length !== 2) throw Error(`${file} no longer holds once: ${from}`)
    text = text.replace(from, () => to)
  }
  src.set(file, Buffer.from(text))
}

let modules
try { modules = bundle(dir, src, true) } finally { fs.rmSync(dir, { recursive: true, force: true }) }
const art = Object.fromEntries([...src].filter(([p]) => /^design\/art\/(emblem-\w+\.svg|[\w-]+\.neutral\.png)$/.test(p)).map(([p, data]) => [p.slice(7), `data:image/${p.endsWith('.svg') ? 'svg+xml' : 'png'};base64,${data.toString('base64')}`]))
const own = f => fs.readFileSync(path.join(here, f), 'utf8').replaceAll('</script', '<\\/script')
const body = /<main-host class="development">[^]*<\/main-host>/.exec(fs.readFileSync(path.join(here, '../../../../desktop/package.mjs'), 'utf8'))[0]
fs.writeFileSync(out, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>Page blocks · test data</title><style>${styles ? styles(src) : src.get('design/theme.css')}${own('src/blocks.css')}${own('strip.css')}</style>
<div id="strip"></div>${body}
<script>${own('data.js')}
${own('host.js')}</script>
<script>const art=${JSON.stringify(art)};const modules={${modules.replaceAll('</script', '<\\/script')}},cache={}
function load(id){if(!cache[id]){cache[id]={};modules[id](cache[id],load)}return cache[id]}
load("browser/development");started()</script></html>`)
console.log(out, Math.round(fs.statSync(out).size / 1024) + ' KB')
