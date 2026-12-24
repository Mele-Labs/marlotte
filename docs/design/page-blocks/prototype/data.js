// Test data. Every file, commit, name, time and result is invented, and nothing here is read from anywhere.
const T0 = Date.now(), MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR
const ago = ms => T0 - ms, iso = ms => new Date(ms).toISOString()
const pg = n => 'pg_' + String(n).padStart(26, '0')
const commit = (id, by, at, title) => ({ id, by, at, title })

const TILES = `import { files, remove } from './disk'
import type { Tile } from './chart'

const DAY = 24 * 60 * 60 * 1000
const KEEP_DAYS = 30

// Every tile on this device, the one opened longest ago first.
export async function keptTiles(): Promise<Tile[]> {
  const all = await files('tiles')
  return all.sort((a, b) => a.openedAt - b.openedAt)
}

// Takes out tiles nobody has opened for thirty days, and says how much room that made.
export async function clearOld(now = Date.now()) {
  let freed = 0
  for (const tile of await keptTiles()) {
    if (tile.pinned) continue
    if (now - tile.openedAt < KEEP_DAYS * DAY) continue
    await remove(tile.path)
    freed += tile.bytes
  }
  return freed
}

// How much room the tiles take now.
export async function tileBytes() {
  return (await keptTiles()).reduce((sum, tile) => sum + tile.bytes, 0)
}`
const DOWNLOAD = `import { network } from './network'
import { save } from './disk'

const TRIES = 3

// Fetches one chart, a piece at a time, and carries on where the last one stopped.
export async function download(chart: Chart, from = 0) {
  for (let tries = 0; tries < TRIES; tries++) {
    try {
      for await (const piece of network.read(chart.url, from)) {
        await save(chart.path, piece, from)
        from += piece.length
      }
      return from
    } catch (error) {
      await wait(1000 * 2 ** tries)
    }
  }
  throw new Error('The download stopped at ' + from)
}`
const WIFI = DOWNLOAD.replace("const TRIES = 3\n", "const TRIES = 5\n")
  .replace("  for (let tries = 0; tries < TRIES; tries++) {\n    try {\n", "  for (let tries = 0; tries < TRIES; tries++) {\n    await network.untilWifi()\n    try {\n")
  .replace("      await wait(1000 * 2 ** tries)\n", "      if (!network.online) await network.untilWifi()\n      else await wait(1000 * 2 ** tries)\n")
const AGE = `// How old a chart is, in words a person would use.
export function ageInWords(days: number) {
  if (days < 1) return 'Today'
  if (days < 90) return days + ' days old'
  return 'Old. Check it before you rely on it.'
}`
const GUIDE = 'docs/offline.md'
const GUIDE_TEXT = "---\ntitle: Charts with no signal\nowner: Engineer\n---\n# Charts with no signal\n\n[![Build](https://img.shields.io/harbor/build.svg)](https://ci.harbor.test/main) ![Coverage](https://img.shields.io/harbor/coverage.svg)\n\nHarbor opens every chart you have **already looked at**, even far from shore.\nOld ones are cleared by [the tile store](../src/charts/tiles.ts), and [the network note](network.md#what-counts-as-online) says what online means.\n\n![The harbour](../art/harbour.png)\n\n## What is kept\n\n| Chart | Kept for | Room |\n|---|---|---|\n| Opened this month | 30 days | 40 MB |\n| Pinned | Always | 12 MB |\n| Never opened | Not kept | None |\n\n## Before you sail\n\n- [x] Open the charts for the trip\n- [ ] Pin the ones for the harbour\n- Check the date in the corner\n  - Under 90 days is fine\n  - Older than that, look for a [newer edition](https://charts.harbor.test/editions)\n\n## Fetching one by hand\n\n```sh\n# Fetches a chart and keeps it\nharbor fetch ferry-lane --keep\nharbor list --kept\n```\n\n> [!NOTE]\n> A chart is a help to a lookout, and never replaces one.\n\n<details>\n<summary>How a lost download carries on</summary>\n</details>\n\n```mermaid\nflowchart LR\n  Lost --> Waiting --> Resumed\n```"
// The same guide after a change: some words, a row, an item, a command and a link.
const GUIDE_NOW = t => t.replace('| Opened this month | 30 days | 40 MB |', '| Opened this month | 60 days | 80 MB |').replace('| Never opened |', '| Opened often | 90 days | 20 MB |\n| Never opened |')
  .replace('even far from shore.\nOld ones', 'even with no signal at all.\nOld ones').replace('harbor fetch ferry-lane --keep', 'harbor fetch ferry-lane --keep --wifi').replace('- Check the date in the corner', '- Charge the tablet\n- Check the date in the corner')
const GUIDE_WIFI = GUIDE_TEXT.replace('Harbor opens every chart', 'On Wi-Fi, Harbor opens every chart').replace('(network.md#what-counts-as-online)', '(network.md#mobile-data)')
const NETWORK = "# When Harbor is online\n\n## What counts as online\n\nHarbor is online when a chart server answers within *two seconds*. A signal with no answer counts as offline.\n\n## Mobile data\n\nCharts wait for Wi-Fi."
const badge = (a, b, c) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="104" height="20"><rect width="104" height="20" rx="3" fill="#555"/><path fill="${c}" d="M56 0h45a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H56z"/><g fill="#fff" font-family="Verdana,sans-serif" font-size="11"><text x="6" y="14">${a}</text><text x="61" y="14">${b}</text></g></svg>`)
// What two sites would send. Nothing is asked for.
const webPictures = { 'https://img.shields.io/harbor/build.svg': badge('build', 'pass', '#3c7a3c'), 'https://img.shields.io/harbor/coverage.svg': badge('cover', '91%', '#3c7a3c') }
const LONG = ['// Written by scripts/chart-names. Don’t change it by hand.', 'export const names = {', ...Array.from({ length: 4180 }, (_, i) => `  c${1000 + i}: '${['Harbour mouth', 'Inner channel', 'North sound', 'Outer banks', 'Ferry lane', 'Breakwater'][i % 6]} ${Math.floor(i / 6) + 1}',`), '}'].join('\n')
const ENV = `# Where charts come from, and what signs a download
CHARTS_URL=
CHARTS_KEY=
SIGNING_SECRET=`

const C = {
  keep: commit('9f31c02', 'engineer', ago(26 * HOUR), 'Clear tiles nobody opens'),
  down: commit('4b7d1e8', 'engineer', ago(3 * DAY), 'Carry on a lost download'),
  age: commit('c20a9f4', 'ux-principal', ago(2 * DAY), 'Say how old a chart is'),
  guide: commit('8c3e5f7', 'engineer', ago(30 * HOUR), 'Write the guide'),
  names: commit('71e6b3d', 'engineer', ago(9 * DAY), 'Name every chart'),
}
// Each file on each branch, newest last. A branch without its own has main's.
const repo = {
  'src/charts/tiles.ts': { main: [{ commit: commit('1d02f7a', 'engineer', ago(8 * DAY), 'Keep tiles on the device'), text: TILES.replace(/\/\/ Takes out[^]*?\n}\n\n/, '') }, { commit: C.keep, text: TILES }] },
  'src/charts/download.ts': { main: [{ commit: C.down, text: DOWNLOAD }], 'charts/wifi-only': [{ commit: commit('e8804ac', 'engineer', ago(50 * MIN), 'Wait for Wi-Fi'), text: WIFI.replace('TRIES = 5', 'TRIES = 3') }], 'worktree:engineer': [{ commit: { id: '', by: 'engineer', at: ago(4 * MIN), title: 'Not committed yet' }, text: WIFI }] },
  'src/charts/age.ts': { main: [{ commit: C.age, text: AGE }], 'charts/age-words': [{ commit: C.age, text: AGE }] },
  'src/charts/names.ts': { main: [{ commit: C.names, text: LONG }] },
  'src/network.ts': { main: [{ commit: C.down, text: "// Whether this device is online, and on what.\nexport const network = {\n  online: true,\n  wifi: false,\n}" }] },
  [GUIDE]: { main: [{ commit: C.guide, text: GUIDE_TEXT }], 'charts/wifi-only': [{ commit: commit('2f6ad90', 'engineer', ago(45 * MIN), 'Say the guide needs Wi-Fi'), text: GUIDE_WIFI }] },
  'docs/network.md': { main: [{ commit: C.down, text: NETWORK }] },
  '.env': { main: [{ commit: { id: '', by: 'owner', at: ago(12 * DAY), title: 'Not committed' }, secret: true, text: ENV }] },
  'art/harbour.png': { main: [{ commit: C.names, image: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 260"><path fill="#cfe3ea" d="M0 0h640v260H0z"/><path fill="#a9cbd6" d="M0 120c90-30 150 20 250 0s170-60 390-10v150H0z"/><path fill="#7fadbd" d="M0 180c120-30 200 10 320-10s200-20 320 0v90H0z"/><path fill="#e9dcc0" d="M0 0h210c20 40-30 70-70 84S40 120 0 116zM470 0h170v92c-60 6-90-20-120-34S464 30 470 0z"/><path fill="none" stroke="#5d5746" stroke-width="2" stroke-dasharray="6 6" d="M250 250C300 180 330 120 360 10"/><circle cx="352" cy="48" r="7" fill="#b4543a"/></svg>')}`, note: '640 by 260, 48 KB' }] },
  'art/tide.caf': { main: [{ commit: C.names, binary: '2.4 MB of sound.' }] },
}
const refs = [
  { id: 'main', name: 'main', note: 'The Ship’s folder', kind: 'branch' },
  { id: 'charts/wifi-only', name: 'charts/wifi-only', note: 'The Engineer’s branch', kind: 'branch' },
  { id: 'charts/age-words', name: 'charts/age-words', note: 'UX Principal’s branch', kind: 'branch' },
  { id: 'worktree:engineer', name: 'Engineer’s worktree', note: 'On charts/wifi-only', kind: 'worktree' },
]
const suggestions = [{ id: 'sg_1', path: 'src/charts/tiles.ts', by: 'inspector', at: ago(18 * MIN), words: 'A chart that is still downloading has tiles that were never opened. This would take them out halfway through.', was: ['    if (tile.pinned) continue'], now: ['    if (tile.pinned || tile.writing) continue'], state: 'waiting' },
  { id: 'sg_2', path: GUIDE, by: 'ux-principal', at: ago(6 * MIN), words: 'People ask how long pinned charts stay. “Always” reads as a promise we can’t keep on a full tablet.', was: ['| Pinned | Always | 12 MB |'], now: ['| Pinned | Until you unpin it | 12 MB |'], state: 'waiting' }]
const decisions = [
  { id: 'keep-tiles', revisions: [{ question: 'How long are tiles kept?', words: 'Thirty days. A pinned chart is never cleared.', at: ago(5 * DAY) }], follows: ['Rule: nothing under thirty days is removed', 'Plan, step 1: Keep the tiles'] },
  { id: 'old-words', revisions: [{ question: 'How does a chart say it is old?', words: 'In words, after ninety days.', at: ago(4 * DAY) }], follows: ['Plan, step 2: Say how old a chart is'] },
  { id: 'wifi', revisions: [{ question: 'May charts download on mobile data?', words: 'Never without asking me.', at: ago(4 * DAY) }], follows: [] },
]
const checks = [
  { id: 'tiles', name: 'Tiles are kept for thirty days', command: 'npm test -- tiles', on: 'main', state: 'passed', commit: '9f31c02', at: ago(40 * MIN), took: 18, said: '14 of 14 tests', output: ['tiles kept 30 days ......... ok', 'pinned tiles stay ......... ok', '14 passed'], behind: 0 },
  { id: 'offline', name: 'Every chart opens with no signal', command: 'npm run offline -- --all', on: 'main', state: 'never', said: '', output: [], behind: 0 },
]
const PAGES = { tiles: pg(1), setup: pg(2), guide: pg(3) }
const para = (id, text) => ({ id, text })
const lines = (text, a, b) => text.split('\n').slice(a - 1, b).join('\n')
const pages = [
  { page: PAGES.setup, title: 'Setting up a Mac', by: 'person:owner', at: ago(9 * DAY), paragraphs: [
    para('p_s1', 'What a new Mac needs before it can build Harbor. Ask me for the values.'),
    para('p_s2', '```text marlotte:file/.env?lines=1-4&on=main\n```'),
    para('p_s3', 'Every chart has a name, and the list is made for you:'),
    para('p_s4', '```ts marlotte:file/src/charts/names.ts?lines=1-60&on=main&at=71e6b3d\n' + lines(LONG, 1, 60) + '\n```'),
    para('p_s5', 'The picture on the first screen:'),
    para('p_s6', '```text marlotte:file/art/harbour.png?lines=1-1&on=main&at=71e6b3d\n```'),
    para('p_s7', 'And the sound of the tide:'),
    para('p_s8', '```text marlotte:file/art/tide.caf?lines=1-1&on=main&at=71e6b3d\n```'),
    para('p_s9', '')] },
  { page: PAGES.guide, title: 'What we tell sailors', by: 'person:owner', at: ago(3 * HOUR), paragraphs: [
    para('p_g1', 'The guide in the app’s own folder, as people read it. I want the first screen to say the same.'),
    para('p_g2', '```md marlotte:file/docs/offline.md?lines=1-28&on=main&at=8c3e5f7\n' + lines(GUIDE_TEXT, 1, 28) + '\n```'),
    para('p_g3', '## Only the part about pinned charts'),
    para('p_g4', '```md marlotte:file/docs/offline.md?lines=19-20&on=main&at=8c3e5f7&in=table\n' + lines(GUIDE_TEXT, 19, 20) + '\n```'),
    para('p_g5', '## What the Engineer’s branch says'),
    para('p_g6', '```md marlotte:file/docs/offline.md?lines=9-10&on=charts/wifi-only&at=2f6ad90&show=changes&against=main\n' + lines(GUIDE_WIFI, 9, 10) + '\n```'),
    para('p_g7', '')] },
  { page: PAGES.tiles, title: 'How old charts are cleared', by: 'person:owner', at: ago(2 * HOUR), paragraphs: [
    para('p_1', 'A chart is kept as tiles on the device, so it opens with no signal. This is the part that lets old ones go. A pinned chart is skipped, however old it is.'),
    para('p_2', '```ts marlotte:file/src/charts/tiles.ts?lines=13-23&on=main&at=9f31c02\n' + lines(TILES, 13, 23) + '\n```'),
    para('p_3', 'Thirty days comes from what I decided:'),
    para('p_4', '[Thirty days. A pinned chart is never cleared.](marlotte:decision/keep-tiles?rev=1)'),
    para('p_5', '```sh marlotte:check/tiles?on=main\nnpm test -- tiles\n```'),
    para('p_6', '## What the Engineer is changing'),
    para('p_7', 'A download waits for Wi-Fi, and tries five times.'),
    para('p_8', '```ts marlotte:file/src/charts/download.ts?lines=4-21&on=worktree:engineer&show=changes&against=main\n' + lines(WIFI, 4, 21) + '\n```'),
    para('p_9', '## Saying that a chart is old'),
    para('p_10', '```ts marlotte:file/src/charts/age.ts?lines=2-6&on=charts/age-words&at=c20a9f4\n' + lines(AGE, 2, 6) + '\n```'),
    para('p_11', '')] },
]
