import * as fs from 'node:fs'
import { posix as path } from 'node:path'
import { execFileSync } from 'node:child_process'

const layers = {
  model: [],
  design: [],
  application: ['model'],
  components: ['design', 'application', 'model'],
  fixtures: ['model'],
  browser: ['application', 'components', 'fixtures', 'blocks'],
  blocks: ['application', 'components', 'design', 'browser'],
}
const layer = (p) => p.split('/')[0]

// Never follow a directory link when enumerating the compiler and artwork inputs.
export function inputs() {
  const paths = ['tsconfig.json', 'tools/build.mjs', 'tools/guard.mjs']
  function walk(p) {
    const stat = fs.lstatSync(p)
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(p)) walk(p + '/' + name)
    } else if (
      stat.isFile() &&
      (/^[\w/-]+\.ts$/.test(p) ||
        /^design\/(theme|marks)\.css$/.test(p) ||
        /^blocks\/([a-z-]+\/)?[a-z]+\.css$/.test(p) ||
        /^design\/art\/[\w.-]+\.(png|svg)$/.test(p))
    ) {
      paths.push(p)
    } else if (stat.isFile() && /^blocks\/([a-z-]+\/)?(orders-)?test\.cjs$/.test(p)) return
    else throw Error('Unexpected input or link ' + p)
  }
  for (const p of paths) if (!fs.lstatSync(p).isFile()) throw Error('Invalid file ' + p)
  for (const dir of Object.keys(layers)) walk(dir)
  return paths.sort()
}

// A plain string holding `${` was meant as a template, and would reach the page as those characters.
export function plainTemplate(text) {
  const open = [] // the brace depth of each ${ } being read
  let depth = 0, i = 0, before = ''
  const quoted = (end) => { // to the end of a string, or of a template's text
    const from = i
    for (; i < text.length; i++) {
      if (text[i] === '\\') i++
      else if (end === '`' && text.startsWith('${', i)) { open.push(depth); i += 2; return }
      else if (text[i] === end) { i++; break }
    }
    before = 'a'
    if (end !== '`' && text.slice(from, i).includes('${')) return text.slice(0, from).split('\n').length
  }
  while (i < text.length) {
    const c = text[i]
    if (text.startsWith('//', i)) { i = text.indexOf('\n', i); if (i < 0) return }
    else if (text.startsWith('/*', i)) i = text.indexOf('*/', i) + 2
    else if (c === '/' && (!/[\w$)\]]/.test(before) || /\breturn\s*$/.test(text.slice(0, i).slice(-12)))) {
      for (let set = false; text[++i] !== '/' || set;) { if (text[i] === '\\') i++; else if (text[i] === '[') set = true; else if (text[i] === ']') set = false }
      i++; before = 'a'
    } else if (c === "'" || c === '"' || c === '`') { i++; const line = quoted(c); if (line) return line }
    else if (c === '}' && open.at(-1) === depth) { open.pop(); i++; quoted('`') }
    else { if (c === '{') depth++; if (c === '}') depth--; if (/\S/.test(c)) before = c; i++ }
  }
}

// Conservative source restrictions complement compiler resolution. This is an
// engineering check for trusted source, not a sandbox for untrusted scripts.
// 'navigator': names the crew role, as a key in a table.
function checkSource(p, text) {
  const line = plainTemplate(text)
  if (line) throw Error('A plain string holds ${ in ' + p + ':' + line)
  if (
    /\b(import\s*(?:\(|\/)|require\b|eval\b|Function\b|process\b|globalThis\b|fetch\b|XMLHttpRequest\b|WebSocket\b|EventSource\b|Worker\b|SharedWorker\b|navigator\b(?!': )|electron\b|show\w+Picker\b)|@ts-(ignore|nocheck|expect-error)|\/\/\/\s*<reference|\\u(?:\{|[0-9a-fA-F]{4})/.test(
      text,
    )
  )
    throw Error('Unsupported import, directive or host API in ' + p)
  if (
    !['browser', 'blocks'].includes(layer(p)) &&
    /\b(window|self|frames|location|sessionStorage|localStorage|indexedDB|document|ownerDocument|defaultView|FileReader|FileSystemHandle|caches)\b/.test(
      text,
    )
  )
    throw Error('Host API in ' + p)
}

function destination(p, id) {
  const target = path.join(path.dirname(p), id) + '.ts'
  if (
    !/^(?:\.\/|(?:\.\.\/)+)[\w/-]+$/.test(id) ||
    (layer(target) !== layer(p) && !layers[layer(p)].includes(layer(target)))
  )
    throw Error(p + ' cannot import ' + id)
  return target
}

// The pinned compiler reports both type-only and value edges, including
// re-exports. Require an exact local filename match for every resolution.
export function checkGraph(sources, report) {
  const graph = new Map(sources.map((p) => [p, []]))
  const seen = new Set()
  let target
  for (const line of report.split(/\r?\n/)) {
    if (!line) continue
    if (!line.startsWith(' ')) {
      target = line
      if (graph.has(line)) seen.add(line)
      else if (!/\/lib\/lib\.[\w.]+\.ts$/.test(line))
        throw Error('Unexpected compiler input ' + line)
    } else if (graph.has(target)) {
      if (line.trimStart().startsWith('Matched by include pattern ')) continue
      const match = line.match(/^\s+Imported via ['"]([^'"]+)['"] from file '([^']+)'$/)
      if (!match || !graph.has(match[2]) || destination(match[2], match[1]) !== target)
        throw Error('Unexpected resolution ' + target + ' ' + line)
      graph.get(match[2]).push(target)
    }
  }
  if (seen.size !== graph.size) throw Error('Missing compiler inputs')
  const active = new Set(),
    done = new Set()
  function visit(p) {
    if (active.has(p)) throw Error('Import cycle ' + [...active, p].join(' -> '))
    if (done.has(p)) return
    active.add(p)
    graph.get(p).forEach(visit)
    active.delete(p)
    done.add(p)
  }
  sources.forEach(visit)
  return graph
}

export function bundle(dir, snapshot, desktop = false) {
  checkPreferences(snapshot)
  const sources = [...snapshot.keys()].filter((p) => p.endsWith('.ts'))
  for (const p of sources) checkSource(p, snapshot.get(p).toString())
  const config = JSON.parse(snapshot.get('tsconfig.json'))
  if (
    config.extends ||
    config.references ||
    config.compilerOptions.paths ||
    config.compilerOptions.baseUrl
  )
    throw Error('External configuration and aliases are unsupported')
  for (const p of [...sources, 'tsconfig.json']) {
    fs.mkdirSync(path.join(dir, path.dirname(p)), { recursive: true })
    fs.writeFileSync(path.join(dir, p), snapshot.get(p))
  }
  const compile = (...args) => {
    try {
      return execFileSync('tsc', ['--pretty', 'false', ...args], {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, GOMAXPROCS: '2' },
      })
    } catch (e) {
      throw Error(
        e.stdout
          ?.split('\n')
          .filter((s) => s.includes('error TS'))
          .join('\n') || e.message,
      )
    }
  }
  const graph = checkGraph(sources, compile('--outDir', 'out', '--explainFiles'))
  // Domain and application code must also typecheck without browser globals.
  fs.writeFileSync(dir + '/clone.d.ts', 'declare function structuredClone<T>(value:T):T')
  fs.writeFileSync(
    dir + '/pure.json',
    JSON.stringify({
      extends: './tsconfig.json',
      compilerOptions: { lib: ['es2022'], noEmit: true },
      include: ['clone.d.ts', 'model/**/*.ts', 'application/**/*.ts', 'fixtures/**/*.ts'],
    }),
  )
  compile('--project', 'pure.json')

  const modules = new Map()
  function add(p) {
    if (modules.has(p)) return
    const emitted = fs.readFileSync(dir + '/out/' + p.replace(/\.ts$/, '.js'), 'utf8')
    const text = emitted.replace(/\brequire\("([^"]+)"\)/g, (_, id) => {
      const next = destination(p, id)
      if (!graph.get(p).includes(next)) throw Error('Unverified require ' + id)
      add(next)
      return 'require(' + JSON.stringify(next.slice(0, -3)) + ')'
    })
    modules.set(p, JSON.stringify(p.slice(0, -3)) + ':function(exports,require){' + text + '\n}')
  }
  add(desktop ? 'browser/development.ts' : 'browser/main.ts')
  if (desktop && [...modules.keys()].some((id) =>
    id.startsWith('fixtures/') || (id.startsWith('browser/') && !['browser/at-work-now.ts','browser/beside.ts','browser/closing-waits.ts','browser/command.ts','browser/comment-box.ts','browser/comment-threads.ts','browser/comments.ts','browser/cut-names.ts','browser/deck-raw.ts','browser/deck.ts','browser/development.ts','browser/edge.ts','browser/folded-work.ts','browser/foot-room.ts','browser/going.ts','browser/hints.ts','browser/life.ts','browser/long-quotes.ts','browser/menu.ts','browser/module-actions.ts','browser/new-voyage.ts','browser/note-mode.ts','browser/note-seats.ts','browser/notes.ts','browser/notices.ts','browser/own-cards.ts','browser/own-pictures.ts','browser/own-plays.ts','browser/own-session.ts','browser/page-drafts.ts','browser/page-list.ts','browser/page-places.ts','browser/page-writer.ts','browser/palette.ts','browser/passage.ts','browser/patch.ts','browser/picture-board.ts','browser/picture-keeper.ts','browser/picture-marks.ts','browser/plan-arrives.ts','browser/quiz.ts','browser/rail-rows.ts','browser/released.ts','browser/reports.ts','browser/result-pictures.ts','browser/said.ts','browser/settles.ts','browser/sheet.ts','browser/ship-card.ts','browser/stands.ts','browser/step-presses.ts','browser/talk-jumps.ts','browser/thing-menus.ts','browser/things.ts','browser/unfinished.ts','browser/updates.ts','browser/voyage-tabs.ts','browser/waits.ts'].includes(id))
  )) throw Error('Desktop includes a simulation or browser bridge')
  return [...modules.values()].join(',')
}

// The app's one stylesheet: the theme, then a picture's marks and the blocks' own.
export const styles = (src) =>
  [...src].filter(([p]) => p === 'design/theme.css').concat([...src].filter(([p]) => /^(design\/marks|blocks\/.*)\.css$/.test(p))).map(([, css]) => css.toString()).join('\n')

// Adopted sinks only. Extend this scope with each migrated surface.
export function checkPreferences(src) {
  const settings = src.get('components/settings.ts').toString()
  const css = styles(src)
  const workspace = src.get('components/workspace.ts').toString()
  const talk = src.get('components/turn.ts').toString()
  if (
    /<(?:button|summary|p|label|strong|h2|small|option)\b[^<>'\n]*>\s*[A-Za-z][^<>$]*<|(?:aria-label|placeholder|title)="[A-Za-z]|\.textContent\s*=\s*['"][A-Za-z]/.test(
      settings,
    ) ||
    /<button\b[^<>'\n]*>\s*[A-Za-z]|aria-label="[A-Za-z]|\bb\(\s*['"][\w-]+['"],\s*['"][A-Za-z]/.test(talk)
  )
    throw Error('Unregistered label')
  if (
    /\.key\s*===\s*['"][A-Za-z0-9+-]['"]/.test(settings) ||
    !workspace.includes('commands.find') ||
    /\.key\s*===\s*['"][A-Za-z0-9+-]['"]/.test(
      workspace.split('root.onkeydown')[1].split('return\n    }')[0],
    )
  )
    throw Error('Unregistered shortcut')
  for (const token of [
    'data-control=',
    'data-alias',
    'operations.rename',
  ])
    if (!settings.includes(token)) throw Error('Missing editor ' + token)
  // Every preference has a row, so one can't be added that he can't change.
  const list = src.get('components/settings-list.ts').toString()
  const fixed = src.get('model/preferences.ts').toString().split('const fixed = {')[1].split('} satisfies')[0]
  for (const [, id] of fixed.matchAll(/^  (\w+)(?::|,)/gm))
    if (id !== 'rail' && !list.includes(`{ id: '${id}'`)) throw Error('Missing setting ' + id)
  if (!css.includes('--talk-column:')) throw Error('Missing conversation tokens')
  const region = css
    .slice(css.indexOf('--talk-column:'))
    .replace(/--[\w-]+\s*:[^;{}]+;/g, '')
    .replace(/@media\s*\(max-width:\s*540px\)/g, '')
    // The Sitting's stack and fold, and the overview's columns: a container query's em is the container's font, so these are px.
    .replace(/@container overview \(max-width: (?:767\.98|479\.98|717\.5)px\)/g, '')
  if (/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(|\d(?:px|deg|vh|rem|ch|ms|s)\b/i.test(region))
    throw Error('Unregistered style')
  for (const [, body] of css.matchAll(/(?:animation|transition)\s*:\s*([^;}]+)/g))
    if (
      !['crew-breathe var(--t-crew-signal) steps(9) infinite', 'lamp-late var(--t-standard) var(--t-lamp-late) backwards',
        // A Voyage's row while it opens.
        'lamp-late var(--t-standard) var(--t-lamp-late) backwards, opening-turn var(--t-turn) linear infinite',
        'quiz-on var(--t-arrival) var(--ease-enter)', 'quiz-settle var(--t-arrival) var(--ease-enter) backwards',
        // The fold (components/fold.ts), on a transition so that it can turn back halfway.
        'rotate var(--t-standard) var(--ease)', 'block-size var(--t-standard) var(--ease), opacity var(--t-standard) var(--ease), content-visibility var(--t-standard) allow-discrete'].includes(body.trim()) &&
      !/^(none\b|reply-arrival\s+var\(--t-arrival\)|background\s+var\(--t-feedback\)|view-arrival var\(--t-standard\)|menu-arrival var\(--t-fast\))/.test(
        body.trim(),
      )
    )
      throw Error('Unregistered motion')
  for (const name of ['answer', 'identity', 'feedback', 'press'])
    if (!css.includes('data-no-' + name)) throw Error('Missing motion control')
}
