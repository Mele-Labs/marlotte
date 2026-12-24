// Builds this folder's index.html: the app's own renderer, with the role page added and an invented Engine in
// place of the real one. The screens come from `main` at BASE. The creator's drawing code comes from this
// branch, since `main` doesn't have it yet. Nothing in workspace/ is changed.
//   node docs/design/role-setup/prototype/build.mjs
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const BASE = '4faac24e'
const here = import.meta.dirname, repo = path.join(here, '../../../..'), out = path.join(here, 'index.html')
const app = fs.mkdtempSync(path.join(os.tmpdir(), 'role-app-')), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'role-setup-'))
try {
  execFileSync('tar', ['-x', '-C', app], { input: execFileSync('git', ['-C', repo, 'archive', BASE, 'workspace', 'desktop/package.mjs'], { maxBuffer: 1 << 28 }) })
  process.chdir(path.join(app, 'workspace'))
  // The app's list of files a window may hold, with this page's two on it.
  fs.writeFileSync('tools/guard.mjs', fs.readFileSync('tools/guard.mjs', 'utf8').replace("['browser/beside.ts'", "['browser/role.ts','browser/role-pop.ts','browser/role-put.ts','browser/beside.ts'"))
  const { inputs, bundle } = await import(path.join(process.cwd(), 'tools/guard.mjs'))
  const src = new Map(inputs().map(p => [p, fs.readFileSync(p)])), mine = path.join(repo, 'workspace')
  for (const f of fs.readdirSync(path.join(mine, 'design/scenery'))) src.set('design/scenery/' + f, fs.readFileSync(path.join(mine, 'design/scenery', f)))
  for (const f of ['components/life.ts', 'components/looks.ts', 'browser/life.ts']) src.set(f, fs.readFileSync(path.join(mine, f)))
  for (const f of fs.readdirSync(path.join(here, 'src'))) src.set((f === 'role-model.ts' ? 'components/' : 'browser/') + f, fs.readFileSync(path.join(here, 'src', f)))

  // Where the app would call this. Each must be found once, so a changed app fails here.
  const edits = JSON.parse(fs.readFileSync(path.join(here, 'edits.json'), 'utf8'))
  for (const [file, all] of Object.entries(edits)) {
    let text = src.get(file).toString()
    for (const [from, to] of all) {
      if (text.split(from).length !== 2) throw Error(`${file} no longer holds once: ${from}`)
      text = text.replace(from, () => to)
    }
    src.set(file, Buffer.from(text))
  }
  const modules = bundle(dir, src, true)
  const art = Object.fromEntries([...src].filter(([p]) => /^design\/art\/(emblem-\w+\.svg|[\w-]+\.neutral\.png)$/.test(p)).map(([p, data]) => [p.slice(7), `data:image/${p.endsWith('.svg') ? 'svg+xml' : 'png'};base64,${data.toString('base64')}`]))
  const own = f => fs.readFileSync(path.join(here, f), 'utf8').replaceAll('</script', '<\\/script')
  const body = /<main-host class="development">[^]*<\/main-host>/.exec(fs.readFileSync('../desktop/package.mjs', 'utf8'))[0]
  fs.writeFileSync(out, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>Role setup · test data</title><style>${src.get('design/theme.css')}${own('strip.css')}${own('role.css')}</style>
<div id="strip"></div>${body}
<script>${own('data.js')}
${own('host.js')}</script>
<script>const art=${JSON.stringify(art)};const modules={${modules.replaceAll('</script', '<\\/script')}},cache={}
function load(id){if(!cache[id]){cache[id]={};modules[id](cache[id],load)}return cache[id]}
load("browser/development");started()</script></html>`)
  console.log(out, Math.round(fs.statSync(out).size / 1024) + ' KB')
} finally { for (const d of [app, dir]) fs.rmSync(d, { recursive: true, force: true }) }
