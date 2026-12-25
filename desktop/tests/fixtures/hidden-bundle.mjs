// The packaged desktop again, sealed the same way, with the hidden entry instead of main. For
// scripts/try-marlotte --hidden: BASE, once BASE/real is packaged. Every file but two is the same.
// It prints the hash its seal carries.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { prepareBundle } from '../../development-bundle.mjs'
const { STOCK_ZIP, PACK_TOOLS } = process.env
const base = process.argv[2], out = path.join(base, 'hidden'), stage = path.join(out, 'src'), name = 'Marlotte Development'
const real = path.join(base, 'real', name + '.app/Contents/Resources')
fs.mkdirSync(out)
createRequire(path.join(PACK_TOOLS, 'package.json'))('@electron/asar').extractAll(path.join(real, 'app.asar'), stage)
const pkg = JSON.parse(fs.readFileSync(stage + '/package.json'))
fs.writeFileSync(stage + '/package.json', JSON.stringify({ ...pkg, main: 'build-test.cjs', silent: true }))
fs.copyFileSync(path.join(import.meta.dirname, 'pages-desktop-main.cjs'), stage + '/build-test.cjs')
const { archive, seal, c } = await prepareBundle({ out, stage, name, profile: 'test', silent: true, STOCK_ZIP, PACK_TOOLS })
await archive()
fs.copyFileSync(path.join(real, 'crew_bridge.node'), c + '/Resources/crew_bridge.node')
console.log(seal())
