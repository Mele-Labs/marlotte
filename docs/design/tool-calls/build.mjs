// Puts the app's own theme, lantern, icons and faces into src/page.html, so index.html opens alone.
//   node docs/design/tool-calls/build.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { stripTypeScriptTypes } from 'node:module'
import { execFileSync } from 'node:child_process'
const at = f => path.join(import.meta.dirname, f), app = f => at('../../../workspace/' + f), read = f => fs.readFileSync(f, 'utf8')
const css = read(app('design/theme.css')), from = (a, b) => css.slice(css.indexOf(a), css.indexOf(b))
const theme = css.slice(0, css.indexOf('\n* {')), lamps = from('/* Lamplight (components/lamp.ts)', '/* What is loading: its lines')
if (!lamps) throw Error('theme.css no longer has the lantern where this looks for it')
const icons = Object.fromEntries([...read(app('design/ui.ts')).matchAll(/^  (\w+):\s*\n?\s*'(<[^\n]*)',$/gm)].map(m => [m[1], m[2]]))
const lamp = stripTypeScriptTypes(read(app('components/lamp.ts'))).replace(/^(import|export \{).*$/gm, '').replaceAll('export ', '')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tool-calls-')), faces = {}
for (const who of ['first-mate', 'engineer', 'lookout', 'navigator', 'surveyor', 'carpenter', 'quartermaster', 'bosun']) {
  execFileSync('sips', ['-Z', '72', app(`design/art/${who}.neutral.png`), '--out', path.join(dir, who + '.png')], { stdio: 'ignore' })
  faces[who] = 'data:image/png;base64,' + fs.readFileSync(path.join(dir, who + '.png')).toString('base64')
}
// The app's own scenery, as its tests build it, in one closure.
const out = path.join(dir, 'js'); execFileSync('tsc', ['--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, app('components/life.ts')], { stdio: 'inherit' })
const mods = fs.readdirSync(out, { recursive: true }).filter(f => f.endsWith('.js')).map(f => `${JSON.stringify(f.slice(0, -3))}: (exports, require) => {\n${read(path.join(out, f))}\n}`)
const scenery = `const { drawing } = (() => { const mods = {${mods.join(',\n')}}, had = {}, load = (from, name) => { const at = from.split('/').slice(0, -1); for (const p of name.split('/')) p === '..' ? at.pop() : p === '.' || at.push(p); const id = at.join('/'); if (!had[id]) mods[id](had[id] = {}, n => load(id, n)); return had[id] }; return load('', './components/life') })()`
fs.rmSync(dir, { recursive: true })
const parts = { '/*THEME*/': theme + lamps, '/*STYLE*/': read(at('src/style.css')), '/*APP*/': `const P = ${JSON.stringify(icons)}, FACES = ${JSON.stringify(faces)}\nconst { lampArt, lampLoops } = (() => {\n${lamp}\nreturn { lampArt, lampLoops } })()`, '/*DATA*/': read(at('src/data.js')), '/*CARD*/': read(at('src/card.js')), '/*SCENES*/': read(at('src/scenes.js')), '/*ART*/': scenery, '/*PAGE*/': read(at('src/page.js')) }
fs.writeFileSync(at('index.html'), Object.entries(parts).reduce((html, [mark, text]) => html.replace(mark, () => text), read(at('src/page.html'))))
