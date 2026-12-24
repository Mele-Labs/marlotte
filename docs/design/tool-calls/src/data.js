// Invented work, shaped like the real thing: a turn of about 150 calls over thirteen minutes, long commands, output of
// thousands of lines, several calls at once, and a crew member who hands part of it to another.
// Times are in seconds. `beat` is what starts together, and what follows waits for all of it.
const Read = (path, lines = 120, s = .3) => ({ kind: 'read', say: ['Reading', 'Read'], of: path, code: true, s, lines })
const Find = (what, files, s = .5) => ({ kind: 'search', say: ['Searching for', 'Searched for'], of: what, code: true, s, files })
const Web = (of, title, text, s = 2.4, more = {}) => ({ kind: 'web', say: ['Opening', 'Opened'], of, title, text, s, ...more })
const Edit = (path, diff, s = .6, more = {}) => ({ kind: 'edit', say: ['Editing', 'Edited'], of: path, code: true, s, diff, ...more })
const Run = (of, cmd, out, s, more = {}) => ({ kind: 'run', say: ['', ''], of, cmd, out, s, ...more })
const Ours = (doing, did, of = '', s = .4) => ({ kind: 'marlotte', say: [doing, did], of, s })

const passed = (n, s, more = []) => ({ n: n + 14, line: i => `✓ charts/${['tiles', 'queue', 'age', 'disk', 'pins'][i % 5]} › case ${i + 1} (${3 + i * 7 % 41} ms)`, end: [...more, '', ` Test Files  61 passed (61)`, `      Tests  ${n.toLocaleString('en-US')} passed (${n.toLocaleString('en-US')})`, `   Duration  ${s} s`] })
const FAILED = { n: 1871, line: i => `✓ charts/${['tiles', 'queue', 'age', 'disk', 'pins'][i % 5]} › case ${i + 1} (${3 + i * 7 % 41} ms)`,
  end: ['✗ charts/age › a pinned chart is never cleared', '  AssertionError: expected 0 to be 1', '    at tests/charts/age.test.ts:88:31', '✗ charts/age › an old tile says how old it is', "  AssertionError: expected '31 days' to be 'over 30 days'", '    at tests/charts/age.test.ts:104:27', '', ' Test Files  1 failed | 60 passed (61)', '      Tests  2 failed | 1,846 passed (1,848)', '   Duration  48 s'] }
const BUILD = { n: 3412, line: i => `[${String(i + 1).padStart(4)}/3412] Compiling ${['ChartView', 'TileStore', 'DownloadQueue', 'HarborKit', 'RouteLine', 'DiskCache'][i % 6]}${i % 6 ? '' : '+Layers'}.swift (arm64)`, end: ['Linking Harbor', 'Signing Harbor.app for this Mac only', 'Built Harbor.app in 1 min 52 s'] }

const SIZES = `cd packages/charts && find data/tiles -type f -name '*.pbf' -newermt '2026-11-24' -print0 | xargs -0 stat -f '%z %m %N' | sort -k2 -n | awk 'BEGIN { split("0 1048576 5242880 26214400", edge, " ") } { size += $1; n += 1; day = int((systime() - $2) / 86400); held[day] += $1 } END { printf "%d tiles, %.1f MB\\n", n, size / 1048576; for (d = 0; d <= 31; d++) if (held[d]) printf "%2d days  %8.1f MB\\n", d, held[d] / 1048576 }' && du -sh data/tiles data/pins data/index.sqlite`
const TESTS = `npx vitest run --config packages/charts/vitest.config.ts --reporter=verbose --pool=forks --poolOptions.forks.maxForks=2 packages/charts/tests packages/shared/tests/time.test.ts packages/shared/tests/disk.test.ts -t '' --bail=0 2>&1 | tee /tmp/charts-tests.log`
const PHONE = `xcrun simctl boot 'iPhone 14' 2>/dev/null; xcodebuild -workspace ios/Harbor.xcworkspace -scheme Harbor -configuration Debug -destination 'platform=iOS Simulator,name=iPhone 14' -derivedDataPath build/ios CODE_SIGNING_ALLOWED=NO build && xcrun simctl install booted build/ios/Build/Products/Debug-iphonesimulator/Harbor.app && xcrun simctl launch booted app.harbor.charts --signal none --chart 12`

const D = {
  guide: ["@@ Offline", "-Charts need a signal the first time and every time after.", "+A chart opens without a signal once it has been downloaded.", "+Tiles are kept for thirty days. Pinned charts are kept until you unpin them.", "+Each chart says how old it is."],
  log: ["@@ Unreleased", "+- Charts open with no signal, and are kept for thirty days.", "+- Each chart says how old it is.", "+- A download carries on from where it was."],
  store: ["@@ keep()", "   async keep(chart: Chart, tile: Tile) {", "-    this.memory.set(tile.key, tile)", "+    const kept = { ...tile, at: this.now() }", "+    this.memory.set(tile.key, kept)", "+    await this.disk.write(chart.id, kept)", "   }"],
  age: ["@@ age", "+export const LONGEST = 30 * DAY", "+export function age(tile: Kept, now: number) {", "+  const days = Math.floor((now - tile.at) / DAY)", "+  return days > 30 ? 'over 30 days' : days === 1 ? '1 day' : `${days} days`", "+}"],
  clear: ["@@ clear()", "-    for (const t of await this.disk.all()) if (t.at < oldest) await this.disk.remove(t)", "+    for (const t of await this.disk.all()) {", "+      if (this.pins.has(t.chart)) continue", "+      if (t.at < oldest) await this.disk.remove(t)", "+    }"],
  view: ["@@ ChartView", "-  const tiles = useRemote(chart)", "+  const tiles = useKept(chart, useRemote)", "   return <Map tiles={tiles}>", "+    {tiles.oldest && <Age of={tiles.oldest} />}", "   </Map>"],
  test: ["@@ age.test.ts", "+  it('a pinned chart is never cleared', async () => {", "+    pins.add('12')", "+    await store.clear(now + 40 * DAY)", "+    expect((await store.get('12')).length).toBe(1)", "+  })"],
}
const files = (dir, names) => names.split(' ').map(n => dir + '/' + n)
const reads = (dir, names, lines = 90) => files(dir, names).map((f, i) => Read(f, lines + i * 37 % 210, .2 + i * 13 % 7 / 10))
const edits = (dir, names, diff) => files(dir, names).map((f, i) => Edit(f, diff, .5 + i % 3 * .3))

// What the Engineer did, and the Lookout for the Engineer.
const LOOKOUT = [{ said: 'Comparing the new queue with the old one.', beats: [reads('src/queue', 'queue.ts retry.ts order.ts'), [Find('retryAfter', ['src/queue/retry.ts', 'src/net/fetch.ts'])], [Read('docs/downloads.md', 214)], [Run('Run the old queue’s own tests against the new one', 'npx vitest run packages/charts/tests/queue --reporter=dot', passed(212, 11), 11)], [Read('tests/queue/order.test.ts', 188)]] }]
const ENGINEER = [
  { said: 'Reading how a download starts.', beats: [reads('src/queue', 'queue.ts retry.ts order.ts wifi.ts'), [Find('startDownload', ['src/queue/queue.ts', 'src/app/open.ts', 'src/app/sync.ts'])], reads('src/net', 'fetch.ts signal.ts')] },
  { said: 'The queue carries on from where it was.', beats: [[Edit('src/queue/queue.ts', D.store)], [Edit('src/queue/retry.ts', D.clear)], [Run('Check the types', 'npx tsc --noEmit -p packages/charts', { n: 0, end: ['No problems found.'] }, 9)], edits('src/queue', 'order.ts wifi.ts index.ts', D.age), [Run('Run the queue’s tests', 'npx vitest run packages/charts/tests/queue', { n: 206, line: i => `✓ queue › case ${i + 1}`, end: ['✗ queue › waits for Wi-Fi', '  Timed out after 5000 ms', '      Tests  1 failed | 211 passed (212)'] }, 14, { fails: 1 })], [Edit('src/queue/wifi.ts', D.store)], [Run('Run the queue’s tests', 'npx vitest run packages/charts/tests/queue', passed(212, 13), 13)]] },
  { said: 'A second look before I hand it back.', beats: [[{ kind: 'crew', who: 'lookout', name: 'Lookout', asked: 'Check the new download queue against the old one. Same order, same number of tries, and nothing lost when the signal drops.', of: 'Check the new queue against the old one', work: LOOKOUT, answer: 'Same order and same five tries. Nothing was lost in 212 cases.', s: 0 }], [Edit('docs/downloads.md', D.age)], [Run('Commit the download queue', "git add src/queue docs/downloads.md && git commit -m 'Carry a download on from where it was'", { n: 0, end: ['[charts-offline 4c1d09e] Carry a download on from where it was', ' 6 files changed, 141 insertions(+), 58 deletions(-)'] }, .8)]] },
]

const TURN = [
  { said: 'I’ll look at how charts load today.', beats: [
    [Run('List the charts package', 'ls -la packages/charts packages/charts/src', { n: 22, line: i => `drwxr-xr-x   ${3 + i}  staff   ${96 + i * 32}  src/part-${i + 1}`, end: ['24 items'] }, .3)],
    reads('src/charts', 'view.tsx tiles.ts layers.ts style.ts index.ts'), [Find('fetchTile', ['src/charts/tiles.ts', 'src/net/fetch.ts', 'src/app/open.ts', 'tests/charts/tiles.test.ts']), Find('new Map<', ['src/charts/tiles.ts', 'src/charts/layers.ts'])],
    reads('src/net', 'fetch.ts signal.ts cache.ts'), reads('src/app', 'open.ts sync.ts settings.ts start.ts routes.ts'), [Find('maxAge|expires|ttl', ['src/net/cache.ts'])], reads('src/shared', 'time.ts disk.ts paths.ts log.ts'), reads('tests/charts', 'tiles.test.ts view.test.tsx layers.test.ts helpers.ts'),
    [Run('Count what is kept, by age', SIZES, { n: 0, end: ['18204 tiles, 611.4 MB', ' 0 days      42.0 MB', ' 1 days      39.8 MB', '12 days     208.1 MB', '29 days     321.5 MB', '612M data/tiles   18M data/pins   4.2M data/index.sqlite'] }, 7)], reads('docs', 'charts.md downloads.md', 160), [Find('IndexedDB|sqlite', ['src/shared/disk.ts', 'src/app/settings.ts', 'docs/charts.md'])], reads('src/pins', 'pins.ts store.ts menu.tsx')] },
  { said: 'Nothing is kept after the app closes. I’m checking what the map library allows.', beats: [
    [Web('maplibre.org/maplibre-gl-js/docs/API', 'Add a protocol', 'A protocol answers a tile’s address with bytes of your own, so a tile can come from disk before the network is asked.')],
    [Web('developer.apple.com/documentation/foundation/filemanager', 'File system basics', 'Files that can be downloaded again belong in Caches, where the system may clear them.'), Web('forum.harbor-example.org/t/offline-tiles/118', '', 'The site refused: 403', 1.1, { fails: 1 })],
    [Find('addProtocol', ['node_modules/maplibre-gl/dist/maplibre-gl.d.ts']), Read('node_modules/maplibre-gl/dist/maplibre-gl.d.ts', 14233, .6)], reads('src/charts', 'source.ts protocol.ts'), [Find('Caches', ['src/shared/paths.ts', 'ios/Harbor/Paths.swift'])], reads('ios/Harbor', 'Paths.swift Disk.swift'), [Find('diskUsed', ['src/shared/disk.ts', 'src/app/settings.ts'])], reads('node_modules/maplibre-gl/src/source', 'protocol.ts tile.ts cache.ts')] },
  { said: 'The Engineer takes the download queue while I change the tile store.', beats: [
    [Ours('Handing over a step:', 'Handed over a step:', 'Carry a download on from where it was')],
    [{ kind: 'crew', who: 'engineer', name: 'Engineer', left: 1, of: 'Carry a download on from where it was', asked: 'If the signal drops during a download, carry on from the last tile that arrived. Try five times, waiting longer before each. Download only on Wi-Fi unless the owner said otherwise.', work: ENGINEER, answer: 'A download carries on from the last tile that arrived. The queue’s 212 tests pass, and the Lookout found the same order and the same number of tries as before.', s: 0 }],
    [Edit('src/charts/tiles.ts', D.store)], [Edit('src/charts/age.ts', D.age)], [Edit('src/charts/tiles.ts', D.clear)], edits('src/charts', 'index.ts source.ts protocol.ts', D.store), [Find('memory.set', ['src/charts/tiles.ts'])], reads('src/charts', 'tiles.ts pins.ts'), [Edit('src/charts/pins.ts', D.clear)], reads('src/shared', 'disk.ts paths.ts'), [Edit('src/shared/disk.ts', D.store)], [Edit('src/shared/paths.ts', D.store)], [Find('disk.write', ['src/charts/tiles.ts', 'src/pins/store.ts'])], [Edit('src/pins/store.ts', D.clear)],
    [Run('Check the types', 'npx tsc --noEmit -p packages/charts', { n: 0, end: ["src/charts/protocol.ts(31,9): error TS2345: 'Tile' is not assignable to 'Kept'.", 'Found 1 error.'] }, 9, { fails: 1 })], [Read('src/charts/protocol.ts', 74)], [Edit('src/charts/protocol.ts', D.store)], [Run('Check the types', 'npx tsc --noEmit -p packages/charts', { n: 0, end: ['No problems found.'] }, 8)],
    [Run('Remove the old tile folder', 'rm -rf packages/charts/data/tiles', undefined, 0, { refused: 'Leave the old tiles. I want to compare.' })]] },
  { said: 'Now a chart can say how old it is.', beats: [
    reads('src/charts', 'view.tsx style.ts'), [Edit('src/charts/view.tsx', D.view)], [Edit('src/charts/age-label.tsx', D.age)], edits('src/charts', 'style.ts layers.ts', D.view), [Find('timeAgo', ['src/shared/time.ts', 'src/app/sync.ts'])], [Edit('src/shared/time.ts', D.age)], edits('src/app', 'open.ts settings.ts', D.view),
    reads('tests/shared', 'time.test.ts disk.test.ts'), edits('tests/charts', 'age.test.ts tiles.test.ts view.test.tsx helpers.ts', D.test), [Run('Check the types', 'npx tsc --noEmit -p packages/charts', { n: 0, end: ['No problems found.'] }, 8)], [Run('Build the app', 'npm run build --workspace packages/charts -- --mode production --sourcemap', { n: 412, line: i => `transformed src/part-${i + 1}.ts`, end: ['Built in 21 s, 1.9 MB'] }, 21)], reads('src/charts', 'view.tsx age-label.tsx age.ts'), [Edit('src/charts/age-label.tsx', D.view)], reads('src/app', 'settings.ts sync.ts routes.ts'), edits('src/app', 'sync.ts settings.ts', D.age)] },
  { said: 'Two tests fail, so I’m fixing those.', beats: [
    [Run('Run every chart test', TESTS, FAILED, 48, { fails: 1 })], reads('tests/charts', 'age.test.ts helpers.ts'), [Read('src/charts/tiles.ts', 141), Read('src/charts/pins.ts', 52), Find('pins.has', ['src/charts/pins.ts'])], [Edit('src/charts/tiles.ts', D.clear)], [Edit('src/charts/age.ts', D.age)], [Edit('tests/charts/age.test.ts', D.test)],
    [Run('Run the two that failed', "npx vitest run packages/charts/tests/charts/age.test.ts -t 'pinned|how old'", passed(2, 1.4), 3)], [Run('Run every chart test', TESTS, passed(1848, 47), 47)], [Run('Look at what changed', 'git diff --stat', { n: 0, end: ['14 files changed, 412 insertions(+), 96 deletions(-)'] }, .2)]] },
  { said: 'Trying it on a phone with no signal.', beats: [
    [Run('Build it, put it on the test iPhone and open chart 12 with no signal', PHONE, BUILD, 112, { asks: 1 })], [Run('Take a picture of chart 12', 'xcrun simctl io booted screenshot build/chart-12.png', { n: 0, end: ['Wrote build/chart-12.png'] }, 1.6)], [Read('build/chart-12.png', 0, .4)], [Run('Time how long chart 12 takes to open', 'node tools/open-time.mjs --chart 12 --signal none --times 40', { n: 40, line: i => `open ${i + 1}: ${38 + i * 5 % 9} ms`, end: ['Middle of 40: 41 ms'] }, 19)], [Edit('src/charts/view.tsx', D.view)], reads('src/charts', 'view.tsx protocol.ts'), [Run('Check the types', 'npx tsc --noEmit -p packages/charts', { n: 0, end: ['No problems found.'] }, 8)]] },
  { said: 'Checking the Engineer’s part with mine.', joins: true, beats: [
    [Ours('Looking at the Engineer’s report', 'Looked at the Engineer’s report')], reads('src/queue', 'queue.ts retry.ts order.ts wifi.ts index.ts'), [Run('Bring the Engineer’s commit in', 'git cherry-pick 4c1d09e', { n: 0, end: ['[charts-offline 90ab1f2] Carry a download on from where it was'] }, .6)], [Run('Run every chart test', TESTS, passed(1848, 49), 49)], [Edit('docs/charts.md', D.guide)], [Edit('docs/downloads.md', D.guide)], [Read('CHANGELOG.md', 310)], [Edit('CHANGELOG.md', D.log)], [Run('Commit it', "git commit -am 'Keep charts for thirty days and say how old they are'", { n: 0, end: ['[charts-offline 17e0c55] Keep charts for thirty days and say how old they are'] }, .7)], [Ours('Reporting the result', 'Reported the result')]] },
]
const ANSWER = ['Charts now open with no signal, from what’s kept on the device. Chart 12 opened in 41 ms on the test iPhone.', 'Tiles stay for 30 days, pinned charts stay for good, and an old chart says how old it is. If the signal drops, a download carries on from the last tile that arrived.', 'All 1,848 chart tests pass. I left the old tile folder in place, as you asked.']

// Gives every call its number and its times. A beat's calls start a moment apart, and thinking comes between beats.
let ids = 0
function plan(parts, from = 0, think = 1.8, by) {
  let t = from; const calls = [], left = []
  const chapters = parts.map((p, c) => {
    if (p.joins && left.length) t = Math.max(t, ...left.map(x => x.to + 1.2))
    const start = t; t += think * 1.4
    p.beats.forEach((beat, b) => {
      let end = t
      beat.forEach((x, i) => {
        const call = { ...x, id: 'c' + ++ids, ch: c, by, at: t + i * .12 }
        if (x.work) { Object.assign(call, plan(x.work, call.at + 1.5, think * 3, call)); call.to += 1 } else call.to = call.at + x.s
        calls.push(call)
        if (x.left) left.push(call); else end = Math.max(end, call.to)
      })
      t = end + think * (.6 + (b * 7 + c * 3) % 5 / 4)
    })
    return { n: c, said: p.said, tell: p.tell, alone: p.alone, at: start }
  })
  return { chapters, calls, to: Math.max(t, ...left.map(x => x.to)) }
}
const LONG = () => plan(TURN), ONE = () => plan([{ said: '', beats: [[Run('Count the charts that are kept', "sqlite3 data/index.sqlite 'select count(*) from charts where kept = 1'", { n: 0, end: ['212'] }, 3.2)]] }], 0, .8)

// The same turn with more crew sent out beside the Engineer, for as many as there might be at once.
const HANDS = [['navigator', 'Navigator', 'Find every screen that opens a chart', 'src/app', 'open.ts routes.ts sync.ts start.ts settings.ts'], ['surveyor', 'Surveyor', 'Measure what is kept on an old phone', 'src/shared', 'disk.ts paths.ts time.ts log.ts'], ['carpenter', 'Carpenter', 'Draw the age label at every size', 'src/charts', 'age-label.tsx style.ts view.tsx layers.ts'], ['quartermaster', 'Quartermaster', 'Check what the map library allows', 'node_modules/maplibre-gl', 'source.ts protocol.ts tile.ts'], ['engineer', 'Engineer', 'Move old pins to the new store', 'src/pins', 'pins.ts store.ts move.ts'], ['bosun', 'Bosun', 'Tidy the test helpers', 'tests/charts', 'helpers.ts view.test.tsx layers.test.ts'], ['surveyor', 'Surveyor', 'Time how long a chart takes to open', 'tools', 'open-time.mjs times.json']]
function crowd(t, n) {
  const first = t.calls.find(c => c.who)
  HANDS.slice(0, n - 2).forEach(([who, name, of, dir, names], i) => {
    const at = first.at + 2 + i * 3, work = [{ said: of + '.', beats: [...reads(dir, names).map(r => [r]), [Run('Check the types', 'npx tsc --noEmit -p packages/charts', { n: 0, end: ['No problems found.'] }, 9 + i)], ...reads(dir, names).map(r => [Edit(r.of, D.age)]), [Run('Run the tests', 'npx vitest run packages/charts/tests', passed(212, 40), 40 + i * 5)], ...reads(dir, names).map(r => [r]), [Run('Run the tests', 'npx vitest run packages/charts/tests', passed(212, 40), 60)]] }]
    const c = { kind: 'crew', who, name, of, asked: of + '.', answer: 'It’s done, and the tests pass.', id: 'c' + ++ids, ch: first.ch, at, s: 0 }
    Object.assign(c, plan(work, at + 1.5, 4, c)); c.to = Math.max(c.to, 262 + i * 4); t.calls.push(c)
  })
  t.calls.sort((a, b) => a.at - b.at); return t
}

// The same work from an agent that reports less: a command with no words of its own, one change to several files at once,
// helpers with no name, and a tool of the owner's that Marlotte has no words for.
function terse(t) {
  const less = calls => calls.reduce((out, c) => {
    const last = out.at(-1)
    if (c.kind === 'edit' && last?.kind === 'edit' && c.ch === last.ch && c.at - last.at < .3) { last.paths = [...last.paths ?? [last.of], c.of]; last.diff = [...last.diff, ...c.diff]; last.to = Math.max(last.to, c.to); return out }
    if (c.kind === 'run') c.of = ''
    if (c.calls) { if (c.by || c.who !== 'engineer') { c.who = ''; c.name = 'Helper' } c.calls = less(c.calls) }
    if (c.kind === 'web') Object.assign(c, { kind: 'other', say: ['Using', 'Used'], of: 'web-reader: open_page', code: false })
    out.push(c); return out
  }, [])
  t.calls = less(t.calls); return t
}

// ---- The hard moments
function later(calls, after, by) { for (const c of calls) { if (c.at > after) { c.at += by; c.to += by } if (c.calls) later(c.calls, after, by) } }
function hold(t, after, by) { later(t.calls, after, by); for (const h of t.chapters) if (h.at > after) h.at += by; t.to += by }
// One command that goes on and on.
function hang(t) { const c = t.calls.find(c => c.cmd === TESTS); for (const x of t.calls) if (x.at > c.at) { x.at += 1500; x.to += 1500 } for (const h of t.chapters) if (h.at > c.at) h.at += 1500; c.to += 1500; t.to += 1500; return c }
// A command that ended well, and then nothing for seven minutes.
function silence(t) { const c = t.calls.findLast(c => c.cmd === TESTS && !c.fails && c.ch === 4); hold(t, c.to - .01, 420); return c }
// Nine at work: one waits on him, one failed, one has said nothing for five minutes.
function trouble(t) {
  crowd(t, 9); const now = t.calls.find(c => c.asks).at + 98, crew = t.calls.filter(c => c.who), who = n => crew.find(c => c.name === n), all = [...crew, ...crew.flatMap(c => c.calls.filter(x => x.calls))]
  const give = (c, from, x) => { c.calls = c.calls.filter(y => y.at < from && !y.calls); for (const y of c.calls) y.to = Math.min(y.to, from); c.calls.push({ ...x, id: 'c' + ++ids, ch: 0, by: c, at: from, to: from + x.s }) }
  for (const c of all) c.to = now + 300
  give(who('Surveyor'), now - 40, { ...Run('Put the app on the old phone', 'xcrun devicectl device install app --device old-iphone build/ios/Build/Products/Debug-iphoneos/Harbor.app', undefined, 340), waits: 1 })
  give(who('Carpenter'), now - 75, Run('Check the label at every size', 'npx playwright test tests/charts/age-label.spec.ts --reporter=line --workers=2', { n: 0, end: ['2 failed, 14 passed'] }, 9, { fails: 1 }))
  give(who('Quartermaster'), now - 325, Run('Fetch the library’s own tests', 'git clone --depth 1 https://example.org/maplibre-gl-js.git build/maplibre', undefined, 625))
  t.to = Math.max(t.to, now + 320); return now
}
// About a hundred and fifty long commands from an agent that says nothing between them.
function many() {
  const at = 'cd /Users/you/harbor && source .venv/bin/activate && ', FORMS = [
    i => [at + `NODE_ENV=test npx vitest run packages/charts/tests/${['tiles', 'queue', 'age', 'disk', 'pins'][i % 5]}/case-${i}.test.ts --reporter=verbose --pool=forks 2>&1 | tail -40`, 6],
    i => [`/bin/zsh -lc "rg -n --hidden -g '!node_modules' 'keep(Tile|Chart)${i % 7}' packages/charts/src packages/shared/src | sort -u"`, 1],
    i => [at + `python tools/measure_tiles.py --since 2026-11-${10 + i % 18} --by age --format table --out build/reports/tiles-${i}.txt`, 11],
    i => [at + `export CI=1 && npx tsc --noEmit -p packages/${['charts', 'shared', 'app'][i % 3]}/tsconfig.json --incremental false`, 8],
    i => [`/bin/zsh -lc "sed -n '${i * 3 + 1},${i * 3 + 80}p' packages/charts/src/${['tiles', 'layers', 'protocol', 'source'][i % 4]}.ts"`, .4],
    i => [at + `xcodebuild -workspace ios/Harbor.xcworkspace -scheme Harbor -destination 'platform=iOS Simulator,name=iPhone 14' test -only-testing:HarborTests/${['Disk', 'Signal', 'Paths'][i % 3]}Tests/testCase${i}`, 24]]
  const beats = Array.from({ length: 150 }, (_, i) => { const [cmd, s] = FORMS[(i * 5 + (i / 7 | 0)) % 6](i); return [Run('', cmd, i % 23 === 22 ? { n: 0, end: ['1 failed'] } : { n: 30, line: n => 'ok ' + (n + 1), end: ['Done'] }, s, i % 23 === 22 ? { fails: 1 } : {}), ...i % 12 === 11 ? edits('src/charts', ['tiles.ts pins.ts age.ts', 'view.tsx', 'disk.ts source.ts'][i % 3], D.store) : []] })
  const t = plan([{ said: '', beats }]); hold(t, t.calls[70].to, 85)
  const from = t.calls.find((c, i) => i > 96 && c.kind === 'run' && t.calls[i - 1].kind === 'run').at + .1, helper = (i, of) => { const at = from + i * .1, c = { kind: 'crew', who: '', name: 'Helper', of, asked: of + '.', answer: 'Done.', id: 'c' + ++ids, ch: 0, at, s: 0 }; Object.assign(c, plan([{ said: of + '.', beats: Array.from({ length: 30 }, (_, n) => { const [cmd, s] = FORMS[(n + i) % 6](n + i * 40); return [Run('', cmd, { n: 0, end: ['Done'] }, s)] }) }], at + 1, 5, c)); return c }
  t.calls.push(...['Find every use of the old store', 'Measure tiles on an old phone', 'Read the map library’s notes', 'List what the tests miss'].map((of, i) => helper(i, of))); t.calls.sort((a, b) => a.at - b.at); t.to = Math.max(t.to, ...t.calls.map(c => c.to)); return t
}

// The same work with messages in it, some long, two almost together, and short remarks between them as well.
function chain() {
  const [look, lib, store, age, fix, phone, check] = TURN, cut = (c, n, tell, said = '') => [{ said: '', tell, beats: c.beats.slice(0, n) }, { ...c, said: said || c.said, beats: c.beats.slice(n) }]
  return plan([
    look,
    ...cut(lib, 2, ['Charts come straight from the network and live in memory, so they’re gone when the app closes. The disk also holds 611 MB of old tiles that nothing reads.', 'I’ll keep tiles on disk for thirty days. First I’m checking what the map library allows.'], 'It can read tiles from disk, so I’m looking at where to keep them.'),
    store,
    ...cut(age, 2, ['Tiles are now kept on disk for thirty days, and pinned charts stay for good. The Engineer is still on the download queue.']),
    { said: '', tell: ['One thing I noticed: the settings screen shows how much space charts take, and it was counting the old folder too.'], beats: [[Read('src/app/settings.ts', 188)]] },
    { said: '', tell: ['It’s a one-line fix, so I’ve included it. Now I’m running every test.'], beats: [[Edit('src/app/settings.ts', D.view)], fix.beats[0]] },
    { ...fix, beats: fix.beats.slice(1) },
    ...cut(phone, 1, ['All 1,848 tests pass. Both failures came from the same place: the age rule was reading the time in seconds, and tiles are saved in milliseconds.', 'Next is a real phone with no signal.'], 'It opened. Now timing it.'),
    ...cut(check, 2, ['Chart 12 opened in 41 ms with no signal, and it says it’s 3 days old.']),
  ])
}

// ---- Turns that try the rule for First mate's words
// Six words that matter just before a command, a short reply with no tool call in it, and a remark one character too long to head.
function weighty() {
  const [look, , , , fix] = TURN, t = plan([
    { said: 'I’ll look at what’s on the disk.', beats: look.beats.slice(0, 4) },
    { said: 'This will delete your saved charts.', beats: [[Run('Empty the chart folder', 'rm -rf ~/Library/Caches/harbor/charts && mkdir -p ~/Library/Caches/harbor/charts', { n: 0, end: ['Done'] }, 5)], [Run('Count what is left', 'find ~/Library/Caches/harbor/charts -type f | wc -l', { n: 0, end: ['0'] }, 1)], [Read('src/charts/disk.ts', 96)]] },
    { said: 'Downloading them again now.', beats: [[Run('Fetch the pinned charts', 'npm run charts:pull -- --pinned --out ~/Library/Caches/harbor/charts', { n: 40, line: n => 'chart ' + (n + 1), end: ['40 charts'] }, 21)], [Read('src/charts/pins.ts', 71)]] },
    { said: 'Chart 7 is gone for good.', alone: true, beats: [] },
    { said: 'Its source was taken down in March, so I’m looking for a copy.', beats: [[Run('Look for another copy of chart 7', 'rg -l "chart-07" ~/Library/Caches/harbor build/ | sort', { n: 0, end: ['No matches'] }, 3)], [Read('src/charts/sources.ts', 140)], [Read('docs/charts.md', 52)]] },
    { said: 'Running the tests.', beats: [fix.beats[0]] },
  ])
  t.answer = ['39 of 40 charts are back.']; return t
}
// A remark before nearly every action. Or one where something failed early and nobody went back to it.
function chatty(old) {
  const said = ['I’ll look at how charts load.', 'Now the tile store.', 'That’s the one.', 'Checking who else uses it.', 'Only the menu does.', 'Changing the store.', 'And its types.', 'Checking the types.', 'One error.', 'Fixed.', 'Running the tests.', 'All of them pass.', 'Last, the notes.']
  const work = [() => Read('src/charts/index.ts', 88), () => Read('src/charts/store.ts', 140), () => Read('src/charts/tiles.ts', 61), () => Run('Find every use of the store', 'rg -n "tileStore" src', { n: 4, line: n => 'src/pins/menu.tsx:' + (n * 9 + 12), end: ['4 matches'] }, 1), () => Read('src/pins/menu.tsx', 120), () => Edit('src/charts/store.ts', D.store), () => Edit('src/charts/types.ts', D.view), () => Run('Check the types', 'npx tsc --noEmit -p tsconfig.json', { n: 0, end: ['1 error'] }, 6, { fails: 1 }), () => Read('src/charts/types.ts', 40), () => Edit('src/charts/types.ts', D.view), () => Run('Check the types', 'npx tsc --noEmit -p tsconfig.json', { n: 0, end: ['Done'] }, 6), () => Read('package.json', 40), () => Edit('docs/charts.md', D.view)]
  const t = plan(said.map((s, i) => ({ said: s, beats: [[work[i]()], ...i % 4 === 3 ? [[Read('src/shared/disk.ts', 50)], [Read('src/shared/time.ts', 30)]] : []] })))
  if (old) { t.calls[3].fails = 1; t.calls[3].out = { n: 0, end: ['rg: src/pins: Permission denied'] } }
  t.answer = ['Charts are kept on disk now.']; return t
}
