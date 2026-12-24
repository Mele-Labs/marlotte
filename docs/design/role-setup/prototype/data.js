// Test data. Every name, file, time and finding is invented, and nothing here is read from anywhere.
const T0 = Date.now(), MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR
const ago = ms => T0 - ms, iso = ms => new Date(ms).toISOString()
const pg = n => 'pg_' + String(n).padStart(26, '0')
const para = (id, words) => ({ id, text: words })

const pages = [
  { page: pg(1), title: 'What offline charts must do', by: 'agent:first-mate@harbor', at: ago(HOUR), paragraphs: [para('p1', 'Charts open with no signal, past the breakwater.')] },
  { page: pg(2), title: 'Sea trial', by: 'person:owner', at: ago(DAY), paragraphs: [para('p2', 'A Saturday on the water before anyone else gets this.')] }]

// The project's files.
const TREE = { 'desktop/charts': 'store.ts tiles.ts view.ts age.ts labels.ts layers.ts zoom.ts', 'desktop/downloads': 'queue.ts wifi.ts progress.ts ask.ts', 'desktop/settings': 'page.ts storage.ts units.ts', 'desktop/shell': 'window.ts menu.ts rail.ts',
  'engine/store': 'tiles.rs expiry.rs index.rs pack.rs', 'engine/sync': 'fetch.rs resume.rs retry.rs clock.rs', 'engine/migrations': '0007_tiles.sql 0008_expiry.sql 0009_packs.sql', 'engine/api': 'charts.rs tides.rs errors.rs',
  'design/screens': 'chart.css downloads.css settings.css empty.css', 'design/tokens': 'color.css type.css space.css', 'design/art': 'buoy.svg compass.svg lighthouse.svg', contracts: 'offline.md storage.md api.md', docs: 'README.md trial.md release.md', 'tests/charts': 'age.test.ts tiles.test.ts zoom.test.ts', 'tests/engine': 'expiry.rs resume.rs pack.rs', scripts: 'build check release' }
const PROJECT = Object.entries(TREE).flatMap(([d, all]) => all.split(' ').map(f => d + '/' + f))

// Last week's finished steps and pull requests, as the Voyages recorded them.
const on = (days, h, m = 0) => { const d = new Date(T0); d.setDate(d.getDate() - days); d.setHours(h, m, 0, 0); return d.getTime() }
const step = (id, title, where, by, at, files) => ({ id, title, where, by, at, files: files.split(' ') })
const push = (pull, title, first, by, at, files) => ({ id: 'pr' + pull + at, pull, first, title, where: first ? 'Opened' : 'New commits', by, at, files: files.split(' ') })
const WEEK = [
  step('w1', 'Pack tiles smaller', 'Harbor charts', 'engineer', on(6, 11, 20), 'engine/store/pack.rs tests/engine/pack.rs'),
  step('w2', 'Write the storage contract', 'Harbor charts', 'first-mate', on(6, 16, 5), 'contracts/storage.md'),
  step('w3', 'Remove tiles on day thirty-one', 'Harbor charts', 'engineer', on(5, 10, 42), 'engine/store/expiry.rs engine/migrations/0008_expiry.sql tests/engine/expiry.rs'),
  step('w4', 'Raise label contrast for sunlight', 'Harbor charts', 'ux-principal', on(5, 15, 10), 'design/tokens/color.css desktop/charts/labels.ts'),
  step('w5', 'Draw the empty chart', 'Harbor charts', 'ux-principal', on(4, 9, 30), 'design/screens/empty.css design/art/buoy.svg'),
  step('w6', 'Carry on a lost download', 'Harbor charts', 'engineer', on(4, 13, 55), 'engine/sync/resume.rs engine/sync/retry.rs tests/engine/resume.rs'),
  step('w7', 'Plan the sea trial', 'Harbor charts', 'first-mate', on(3, 11, 0), 'docs/trial.md'),
  step('w8', 'Say when the tide turns', 'Tide alerts', 'engineer', on(2, 10, 15), 'engine/api/tides.rs contracts/api.md'),
  step('w9', 'Choose units', 'Tide alerts', 'engineer', on(2, 17, 40), 'desktop/settings/units.ts'),
  step('w10', 'Show progress of a download', 'Harbor charts', 'engineer', on(1, 14, 25), 'desktop/downloads/progress.ts design/screens/downloads.css'),
  step('w11', 'Shorten the release script', 'Tide alerts', 'engineer', on(1, 18, 5), 'scripts/release'),
  push(206, 'Pack tiles smaller', true, 'engineer', on(6, 12, 2), 'engine/store/pack.rs tests/engine/pack.rs'),
  push(209, 'Remove tiles on day thirty-one', true, 'engineer', on(5, 11, 5), 'engine/store/expiry.rs engine/migrations/0008_expiry.sql'),
  push(209, 'Remove tiles on day thirty-one', false, 'engineer', on(5, 11, 11), 'engine/migrations/0008_expiry.sql'),
  push(209, 'Remove tiles on day thirty-one', false, 'engineer', on(5, 14, 30), 'engine/store/expiry.rs'),
  push(211, 'Raise label contrast for sunlight', true, 'ux-principal', on(5, 15, 40), 'design/tokens/color.css desktop/charts/labels.ts'),
  push(214, 'Say when the tide turns', true, 'engineer', on(2, 10, 50), 'engine/api/tides.rs contracts/api.md'),
  push(216, 'Carry on a lost download', true, 'engineer', on(1, 9, 20), 'engine/sync/resume.rs engine/sync/retry.rs')]
const PLAN = { s1: 'Keep the tiles', s2: 'Say how old a chart is', s3: 'Ask before a download' }
const WORK = {
  s1: { by: 'engineer', commit: '8c1f2e4', files: ['desktop/charts/store.ts', 'engine/store/tiles.rs', 'engine/migrations/0009_packs.sql'] },
  s2: { by: 'ux-principal', commit: '41aa07c', files: ['design/screens/chart.css', 'desktop/charts/age.ts'] },
  s3: { by: 'engineer', commit: '77d0b3a', files: ['desktop/downloads/ask.ts', 'design/screens/downloads.css'] } }
const PULL = { n: 218, title: 'Keep chart tiles for thirty days', waits: [['done', 'Checks', '6 of 6 passed'], ['ring', '#214 deployed to test', 'Merged, not deployed yet']], work: { by: 'engineer', commit: '8c1f2e4', files: ['desktop/charts/store.ts', 'engine/store/tiles.rs', 'engine/migrations/0009_packs.sql'] } }
const reviewers = ['inspector', 'ux-principal']

const MODELS = [['Opus 5.6', 'Reads the most closely'], ['Sonnet 5.6', 'Quicker, for smaller work'], ['Haiku 5.5', 'Quickest, for simple checks'], ['Same as Claude Code', 'Whatever you have set there']]
const wears = (species, coat, marking, expression, headwear, eyewear, neckwear, colour, emblem = 'star') => ({ species, coat, marking, expression, headwear, eyewear, neckwear, colour, facing: 'right', emblem })
const newcomer = wears('redpanda', 'warm', 'blaze', 'bright', 'goggles', 'none', 'kerchief', 'mint', 'gull')
const trigger = (id, when, areas, holds, since) => ({ id, on: true, when, areas, holds, since })
const roles = [
  { name: 'first-mate', title: 'First mate', page: pg(601), look: null, model: 'Opus 5.6', may: { write: 'alone', message: 'alone', assign: 'alone', merge: 'alone', release: 'asks' }, triggers: [],
    brief: ['Agree the goal with me, get to a plan I can approve, and bring the crew’s work together.', 'Tell me the outcome first. Ask only what would change the plan.'] },
  { name: 'engineer', title: 'Engineer', page: pg(602), look: null, model: 'Opus 5.6', may: { write: 'alone', message: 'alone', assign: 'no', merge: 'no', release: 'asks' }, triggers: [],
    brief: ['Build one step at a time, with the tests that prove it.', 'Fix the cause, not the place it shows.'] },
  { name: 'inspector', title: 'Inspector', page: pg(603), look: { world: '', t: wears('ram', 'cool', 'freckles', 'calm', 'straw', 'round', 'oilskin', 'coral', 'key') }, model: 'Opus 5.6', may: { write: 'alone', message: 'alone', assign: 'no', merge: 'no', release: 'asks' },
    past: { n: 8, minutes: [3, 9], tokens: [40, 190] },
    triggers: [trigger('in1', 'step', ['engine/store/', 'engine/migrations/'], true, on(20, 9)), trigger('in2', 'pull', ['engine/', 'contracts/'], true, on(20, 9))],
    brief: ['Find what would hurt someone who relies on this. Charts are used at sea, so a chart that is missing or wrong is the worst thing we can ship.', '- Could anything a person saved be lost, or go stale without saying so?', '- What happens with no network, a full disk, or the app closed halfway?', '- Does it do what the step says, and nothing it doesn’t?', 'Try it before you say it works. Name the file and what goes wrong. If nothing does, say so in a line.'] },
  { name: 'ux-principal', title: 'UX Principal', page: pg(604), look: { world: '', t: wears('walrus', 'warm', 'plain', 'bright', 'headscarf', 'none', 'scarf', 'mint', 'wave') }, model: 'Opus 5.6', may: { write: 'alone', message: 'alone', assign: 'no', merge: 'no', release: 'asks' },
    past: { n: 5, minutes: [4, 11], tokens: [60, 210] }, triggers: [trigger('ux1', 'step', ['design/'], true, on(12, 9)), trigger('ux2', 'step', ['desktop/charts/'], false, on(12, 9))],
    brief: ['Use it as somebody on a moving deck would: one hand, sun on the screen, no time.', '- Can they tell what to do first?', '- Are the empty, slow and failed screens drawn?', '- Would a person say these words?'] }]
const STARTS = [
  { id: 'inspector', name: 'Inspector', what: 'A copy of the one you have', triggers: roles[2].triggers, brief: roles[2].brief },
  { id: 'missed', name: 'What was missed', what: 'Where the work stops short of what you asked', triggers: [trigger('', 'step', [], false)], brief: ['Read what I asked for, then the work. Say what is missing, what only half works, and which of my rules it breaks.'] },
  { id: 'callers', name: 'API reader', what: 'Reads an interface as somebody who has to call it', triggers: [trigger('', 'pull', ['engine/api/', 'contracts/'], true)], brief: ['Read the interface as someone who can’t see how it works.', '- Which names would mislead them?', '- Which errors couldn’t they tell apart?', '- What breaks for the people calling it today?'] },
  { id: 'screens', name: 'Screen tester', what: 'Uses each screen as the person it is for', triggers: [trigger('', 'step', ['design/', 'desktop/'], true)], brief: ['Use the screen as the person it is for, with the keyboard as well.', '- Is every state drawn, empty and failed too?', '- Would they say these words?'] },
  { id: 'year', name: 'A year from now', what: 'Reads the design as whoever has to run it later', triggers: [trigger('', 'pull', ['engine/'], false)], brief: ['Read this as the person who runs it a year from now. Look for two places that own one fact, and failures nothing answers. Suggest the simpler shape if there is one.'] }]
