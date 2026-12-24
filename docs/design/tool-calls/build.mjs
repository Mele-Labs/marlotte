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
for (const who of ['first-mate', 'engineer', 'lookout']) {
  execFileSync('sips', ['-Z', '72', app(`design/art/${who}.neutral.png`), '--out', path.join(dir, who + '.png')], { stdio: 'ignore' })
  faces[who] = 'data:image/png;base64,' + fs.readFileSync(path.join(dir, who + '.png')).toString('base64')
}
// The open sea from the project's own painting, below its words and clear of its rocks: far water with the horizon, and near water.
const hero = at('../art-direction/references/hero-0.12.png'), cut = (name, x, y, w, h) => { const f = path.join(dir, name); execFileSync('sips', ['-c', h, w, '--cropOffset', y, x, '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', hero, '--out', f].map(String), { stdio: 'ignore' }); return 'url(data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64') + ')' }
const sea = `:root { --sea-far: ${cut('far.jpg', 2, 574, 420, 80)}; --sea-near: ${cut('near.jpg', 2, 634, 420, 100)}; }\n`, sails = 'data:image/svg+xml;base64,' + fs.readFileSync(app('design/art/emblem-dark.svg')).toString('base64')
fs.rmSync(dir, { recursive: true })
const parts = { '/*THEME*/': theme + lamps, '/*STYLE*/': sea + read(at('src/style.css')), '/*APP*/': `const P = ${JSON.stringify(icons)}, FACES = ${JSON.stringify(faces)}\nconst { lampArt, lampLoops } = (() => {\n${lamp}\nreturn { lampArt, lampLoops } })()`, '/*DATA*/': read(at('src/data.js')), '/*CARD*/': read(at('src/card.js')), '/*SCENES*/': read(at('src/scenes.js')), '/*ART*/': `const SAILS = ${JSON.stringify(sails)}`, '/*PAGE*/': read(at('src/page.js')) }
fs.writeFileSync(at('index.html'), Object.entries(parts).reduce((html, [mark, text]) => html.replace(mark, () => text), read(at('src/page.html'))))
