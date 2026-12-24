// Builds this folder's index.html: the app's own screens with Decisions added, on an invented Engine.
// The screens and the database block come from one commit of design/databases, so nothing here changes them.
//   node docs/design/decisions/prototype/build.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const FROM = '1b0240d5', here = import.meta.dirname, out = path.join(here, 'index.html')
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'decisions-'))
execFileSync('tar', ['x', '-C', base], { input: execFileSync('git', ['archive', FROM, 'workspace', 'desktop/package.mjs', 'docs/design/databases/prototype'], { cwd: path.join(here, '../../../..'), maxBuffer: 1 << 29 }) })
const theirs = path.join(base, 'docs/design/databases/prototype'), read = f => fs.readFileSync(f, 'utf8')
process.chdir(path.join(base, 'workspace'))
const { inputs, bundle, styles } = await import(path.join(process.cwd(), 'tools/guard.mjs'))
const src = new Map(inputs().map(p => [p, fs.readFileSync(p)]))
const put = (from, to) => { for (const f of fs.readdirSync(from)) src.set(to + '/' + f, fs.readFileSync(path.join(from, f))) }
put(path.join(theirs, 'src/blocks/database'), 'blocks/database')
put(path.join(here, 'src/blocks/decisions'), 'blocks/decisions')
put(path.join(here, 'src/application'), 'application')

// Where the app would call it. Each must be found once, so a changed app fails here.
const databases = new Function('return ' + /const edits = (\{[^]*?\n\})\nfor/.exec(read(path.join(theirs, 'build.mjs')))[1])()
const edits = {
  'design/ui.ts': [["  home: '<path", "  decision: '<path d=\"M3 4.500h3.500V8A3.200 3.200 0 0 1 4 11.300M9.500 4.500H13V8a3.200 3.200 0 0 1-2.500 3.300\"/>',\n  partly: '<circle cx=\"8\" cy=\"8\" r=\"5.25\"/><path d=\"M8 2.750a5.250 5.250 0 0 1 0 10.500z\" fill=\"currentColor\"/>',\n  home: '<path"]],
  'blocks/kinds.ts': [["import { decided } from './decided/block'", "import { decisions as decided } from './decisions/block'"]],
  'model/page-text.ts': [['(marlotte:database\\/db_\\w+(?:\\/vw_\\w+)?\\)$/'.replace('(', '\\('), '(marlotte:(?:database\\/db_\\w+(?:\\/vw_\\w+)?|decision\\/[\\w-]+)\\)$/'.replace('(', '\\(')]],
  'browser/page-writer.ts': [
    ["head: word || n ? undefined : 'Databases'", "head: (x as { head?: string }).head ?? (word || n ? undefined : 'Databases')"],
    ["import { embeds }", "import { decided } from '../application/decisions'\nimport { embeds }"],
    ["  function hideBar() {", "  // What is decided about the words selected, and a way to decide them.\n  const settle = handle('Decisions', 'Decisions about this', icon('<path d=\"M3 4.500h3.500V8A3.200 3.200 0 0 1 4 11.300M9.500 4.500H13V8a3.200 3.200 0 0 1-2.500 3.300\"/>'))\n  settle.dataset.decAsk = ''\n  settle.onclick = () => decided.about(settle, getSelection()!.toString().trim())\n  choices.push(settle)\n  function hideBar() {"],
  ],
  'browser/page-drafts.ts': [["section.journey, section.crew')]", "section.journey, section.crew, section.decisions')]"]],
  'browser/development.ts': [
    ["import { embeds } from", "import { attachDecisions } from '../blocks/decisions/place'\nimport { decided as settled } from '../application/decisions'\nimport { embeds } from"],
    ["  if (host?.pages) pages = attachPages(", "  attachDecisions(root, async () => { if (!(await canLeave())) return false; journey?.leave(); crew?.leave(); return true }, (id, name, text) => void startConversation(firstMate, { text, about: { kind: 'Decision', id, name } }))\n  if (host?.pages) pages = attachPages("],
    ["      { id: 'go home', title: 'Home',", "      ...settled.find('').map((d): Item => ({ id: 'decision ' + d.id, title: d.words, icon: 'decision' as Item['icon'], note: d.note, run: go('decision ' + d.id, () => settled.open(d.id)) })),\n      { id: 'go decisions', title: 'Decisions', icon: 'decision' as Item['icon'], run: () => settled.open() },\n      { id: 'go home', title: 'Home',"],
  ],
  'components/palette.ts': [
    ["import { escape as e, icon,", "import { decided } from '../application/decisions'\nimport { escape as e, icon,"],
    ["  const go = { name: 'Go to', items: matching(things, query)", "  const rank = new Map(decided.find(query).map((d, n) => ['decision ' + d.id, n])), about = { name: 'Decisions', items: things.filter(i => rank.has(i.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!).slice(0, 5) }, asks = /\\bdeci/i.test(query)\n  const go = { name: 'Go to', items: matching(things.filter(i => !i.id.startsWith('decision ')), query)"],
    ["  return shown([...best(act) < best(go) ? [act, go] : [go, act], {", "  return shown([...asks ? [about] : [], ...best(act) < best(go) ? [act, go] : [go, act], ...asks ? [] : [about], {"],
  ],
  'components/journal.ts': [
    ["Marlotte records this as your answer. Work won’t start or stop when you answer.", "Your answer is saved in Decisions. Work won’t start or stop when you answer."],
    ["import { escape as e,", "import { decided as settled } from '../application/decisions'\nimport { escape as e,"],
    ["      ${now ?? ''}\n    </div>\n    ${homePhase(s, actionable)}", "      ${settled.step(s.id)}\n      ${now ?? ''}\n    </div>\n    ${homePhase(s, actionable)}"],
  ],
  'components/own-session.ts': [
    ["import { escape as e, icon,", "import { decided } from '../application/decisions'\nimport { escape as e, icon,"],
    ["'reads this next' : 'Sending'}</small>` : i.unsent ? '<small>Not sent</small>' : ''))".replace("'reads", 'reads').replace("next'", "next`"), "reads this next` : 'Sending'}</small>` : i.unsent ? '<small>Not sent</small>' : '') + decided.under(i.id))"],
    ["${messageBody(i.text)}</div>`)\n    case 'note'", "${messageBody(i.text)}</div>` + decided.under(i.id))\n    case 'note'"],
  ],
  // A decision is changed on its own page, so its list has no cell to write in and no field to add.
  'blocks/database/block.ts': [
    ["    if (!r) return fieldMenu(cell, f)\n", "    if (!r) return fieldMenu(cell, f)\n    if (id === 'db_dec') return open(r)\n"],
    ["  const open = (r: Row) => embeds.open(r.page, where.back())", "  const open = (r: Row) => id === 'db_dec' ? decided.open(r.id) : embeds.open(r.page, where.back())"],
    ["import { embeds, type Back }", "import { decided } from '../../application/decisions'\nimport { embeds, type Back }"],
    [", { name: 'New field', mark: icon('plus'), head: '', run: () => newField(b, d, view(), show) }]", ", ...(id === 'db_dec' ? [] : [{ name: 'New field', mark: icon('plus'), head: '', run: () => newField(b, d, view(), show) }])]"],
    ["      { name: 'Rename', head: '', run: () => ask(b, 'Name of this field'", "      ...(id === 'db_dec' ? [] : [{ name: 'Rename', head: '', run: () => ask(b, 'Name of this field'"],
    ["name => port().changeField(id, f.id, { name })) },\n", "name => port().changeField(id, f.id, { name })) }]),\n"],
    ["        { name: 'Remove this field', run: () => undoable(`Removed “${f.name}”`, port().removeField(id, f.id)) }]),", "        ...(id === 'db_dec' ? [] : [{ name: 'Remove this field', run: () => undoable(`Removed “${f.name}”`, port().removeField(id, f.id)) }])]),"],
    ["ev.key === 'Backspace' || ev.key === 'Delete')) {\n      done()", "ev.key === 'Backspace' || ev.key === 'Delete')) {\n      done()\n      if (id === 'db_dec') return"],
    ["    if (ev.key.length === 1 && !ev.altKey) {", "    if (ev.key.length === 1 && !ev.altKey && id !== 'db_dec') {"],
    ["  function shift(card: HTMLElement, by: number) {\n", "  function shift(card: HTMLElement, by: number) {\n    if (id === 'db_dec') return\n"],
    ["    if (!card || ev.button ||", "    if (id === 'db_dec' || !card || ev.button ||"],
  ],
}
for (const all of [databases, edits]) for (const [file, list] of Object.entries(all)) {
  let text = src.get(file).toString()
  for (const [from, to] of list) {
    if (text.split(from).length !== 2) throw Error(`${file} no longer holds once: ${from}`)
    text = text.replace(from, () => to)
  }
  src.set(file, Buffer.from(text))
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'decisions-out-'))
let modules
try { modules = bundle(dir, src, true) } finally { fs.rmSync(dir, { recursive: true, force: true }) }
const art = Object.fromEntries([...src].filter(([p]) => /^design\/art\/(emblem-\w+\.svg|[\w-]+\.neutral\.png)$/.test(p)).map(([p, data]) => [p.slice(7), `data:image/${p.endsWith('.svg') ? 'svg+xml' : 'png'};base64,${data.toString('base64')}`]))
const safe = text => text.replaceAll('</script', '<\\/script')
const body = /<main-host class="development">[^]*<\/main-host>/.exec(read(path.join(base, 'desktop/package.mjs')))[0]
fs.writeFileSync(out, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>Decisions · test data</title><style>${styles(src)}${read(path.join(theirs, 'strip.css'))}</style>
<div id="strip"></div>${body}
<script>${safe(read(path.join(theirs, 'data.js')))}
${safe(read(path.join(here, 'data.js')))}
${safe(read(path.join(theirs, 'host.js')))}
{${safe(read(path.join(here, 'host.js')))}}</script>
<script>const art=${JSON.stringify(art)};const modules={${safe(modules)}},cache={}
function load(id){if(!cache[id]){cache[id]={};modules[id](cache[id],load)}return cache[id]}
load("browser/development");started()</script></html>`)
fs.rmSync(base, { recursive: true, force: true })
console.log(out, Math.round(fs.statSync(out).size / 1024) + ' KB')
