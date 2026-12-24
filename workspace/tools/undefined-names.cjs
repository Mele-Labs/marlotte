// Finds a name that no file defines, such as one lost in a merge, before a test trips over it.
//
//   node workspace/tools/undefined-names.cjs
//
// Asks tsc about desktop/*.cjs, desktop/tests/*.cjs and workspace/tools/*.cjs, and heeds only what it says of
// unknown names. Prints a line for each and exits 1. With no tsc, or one that finds nothing wrong in a file
// made wrong on purpose, it says so and exits 1. It can't see a name the browser also has, such as `status`.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { spawnSync } = require('node:child_process')
const root = path.resolve(__dirname, '../..')

// The one on the PATH, as the stage uses, or else where it is usually installed.
function compiler() {
  const cached = path.join(os.homedir(), '.npm/_npx')
  const places = [...(process.env.PATH ?? '').split(path.delimiter).filter(path.isAbsolute), '/opt/homebrew/bin', '/usr/local/bin',
    ...(fs.existsSync(cached) ? fs.readdirSync(cached).map(x => path.join(cached, x, 'node_modules/.bin')) : [])]
  return places.map(x => path.join(x, 'tsc')).find(x => fs.existsSync(x) && /^Version /.test(spawnSync(x, ['-v'], { encoding: 'utf8' }).stdout ?? ''))
}

// What Node has besides what tsc knows, in the files that say so.
const NODE = ['require', 'module', 'exports', 'process', 'Buffer', 'global', '__dirname', '__filename', 'setImmediate', 'clearImmediate']
// The page has this one when the function that uses it is sent there.
const GIVEN = [['workspace/tools/reports.cjs', 'load']]

function undefinedNames(at = root) {
  const tsc = compiler()
  if (!tsc) return { failed: 'tsc was not found on the PATH, in Homebrew or in the npx cache' }
  const temp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'undefined-names-'))
  try {
    const put = (name, text) => { fs.writeFileSync(path.join(temp, name), text); return path.join(temp, name) }
    const files = ['desktop', 'desktop/tests', 'workspace/tools'].flatMap(dir => fs.readdirSync(path.join(at, dir)).filter(x => x.endsWith('.cjs')).map(x => dir + '/' + x))
      .filter(x => x !== 'desktop/inspection-preload.cjs')
    // This preload runs only joined after two others, so it is read joined, and its lines are counted from its own first.
    const own = fs.readFileSync(path.join(at, 'desktop/inspection-preload.cjs'), 'utf8')
    const joined = require(path.join(at, 'desktop/preload-source.cjs')).inspectionPreload()
    if (!joined.endsWith(own)) return { failed: 'desktop/preload-source.cjs no longer ends with inspection-preload.cjs' }
    const before = joined.slice(0, -own.length).split('\n').length - 1
    const more = [put('node.d.ts', NODE.map(x => `declare var ${x}: any\n`).join('')), put('joined.cjs', joined), put('wrong.cjs', 'neverDefined\n')]
    const said = spawnSync(tsc, ['--noEmit', '--allowJs', '--checkJs', '--noResolve', '--moduleDetection', 'force', '--types', '', '--pretty', 'false', ...files, ...more],
      { cwd: at, encoding: 'utf8', maxBuffer: 1 << 28 })
    // It goes by the words, since the number differs with the name: a lost `path` or `test` has one of its own.
    const text = new Map(), lines = file => text.get(file) ?? text.set(file, fs.readFileSync(file, 'utf8').split('\n')).get(file)
    const found = [...(said.stdout ?? '').matchAll(/^(.+?)\((\d+),(\d+)\): error TS\d+: (?:Cannot find name|No value exists in scope for the shorthand property) '([\w$]+)'/gm)]
      .map(([, file, line, column, name]) => ({ file: path.resolve(at, file), line: +line, column, name }))
      // tsc says the same of the 'os' in require('os'), which is a module and not a name.
      .filter(x => !/['"`]/.test(lines(x.file)[x.line - 1][x.column - 1]))
    if (!found.some(x => x.name === 'neverDefined')) return { failed: `${tsc} did not find a name that is wrong on purpose: ${(said.error?.message ?? said.stderr + said.stdout).trim().slice(0, 200)}` }
    const names = []
    for (const x of found) {
      let file = path.relative(at, x.file), { line } = x
      if (x.name === 'neverDefined' && x.file === more[2]) continue
      if (x.file === more[1]) { if (line <= before) file = 'desktop/preload-source.cjs (joined)'; else { file = 'desktop/inspection-preload.cjs'; line -= before } }
      if (!GIVEN.some(([f, n]) => f === file && n === x.name)) names.push(`${file}:${line}:${x.column} ${x.name} is not defined here`)
    }
    return { names, files: files.length + 1 }
  } finally { fs.rmSync(temp, { recursive: true, force: true }) }
}

module.exports = { undefinedNames }
if (require.main === module) {
  const { failed, names, files } = undefinedNames(process.argv[2] && path.resolve(process.argv[2]))
  if (failed) console.error('Undefined names: could not check. ' + failed)
  else if (names.length) console.error(names.join('\n'))
  else console.log(`Undefined names: none in ${files} files`)
  process.exitCode = failed || names.length ? 1 : 0
}
