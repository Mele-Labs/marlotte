// Invented decisions for an invented Ship, Harbor: sea charts that work with no signal.
const back = n => T0 - n * DAY
const r = (words, n, where = 'a conversation with First mate', more = {}) => ({ words, at: back(n), where, ...more })
const HC = { voyage: 'harbor' }, TA = { voyage: 'tides' }
const seen = (words, more = {}) => ({ is: 'holds', seen: true, words, on: Number(/pull request (\d+)/.exec(words)[1]), ...more }), told = words => ({ is: 'holds', words })
const plan = (name, step, part, revision = 1, more = {}) => ({ kind: 'plan', name, within: 'Harbor charts', voyage: 'harbor', step, revision, part, who: ['engineer'], state: 'In progress', ...more })
const change = (number, name, who, state, part, revision = 1, more = {}) => ({ kind: 'pull', number, name, who, state, part, revision, page: PAGES.pulls, ...more })
const rule = (name, found, more = {}) => ({ kind: 'rule', name, revision: 1, found, ...more })
const quoted = (name, page, line) => ({ kind: 'page', name, page, revision: 1, line }), over = (name, done = 'Not checked') => ({ kind: 'voyage', name, revision: 1, done })
const d = (id, area, question, revisions, followers = [], more = {}) => ({ id, area, question, revisions, followers, ...more })
const CLASH = 'One says mobile data is never used. The other uses it to get the tide times.', SEEN = 'Seen when your quiz for Tide alerts was finished, 20 Dec.'
const SETTLE = { both: { on: 'wifi-only', words: 'Only on Wi-Fi, except tide times. Never use mobile data for charts, even when it’s fast.' }, allows: { 'wifi-only': 'Charts could then use mobile data.', 'tide-times': 'Tide times would then wait for Wi-Fi.' } }
// Forty things that use one decision.
const DONE = ['Zoom buttons', 'Depth switch', 'Chart picker', 'First open', 'Harbour list', 'Search field', 'Compass', 'Ruler', 'Night switch', 'Share a chart', 'Download list', 'Pause a download', 'Delete a chart', 'Units', 'Marks and buoys', 'Notes on a chart', 'Tide table', 'Track a trip', 'Stop a trip', 'Crew list', 'Settings', 'Help', 'Turn the chart', 'Centre on the boat', 'Layers', 'Light list', 'Radio channels', 'Berth booking']
const GLOVES = [rule('Every button is 56 points or more', seen('The button test passed 2 hours ago on pull request 217. It measured 212 buttons.')),
  change(217, 'Say in words when a chart is old', ['ux-principal'], 'Changes asked', 'The age opens with a full-width press'), change(211, 'Raise label contrast for sunlight', ['ux-principal'], 'Waiting for review', 'Labels grow with their buttons'), change(216, 'Carry on a download after a lost network', ['engineer'], 'Waiting for review', 'A large “Carry on” button'),
  plan('Ask before a download', 's3', 'Two buttons, each as wide as a thumb', 1, { who: [], state: 'Queued' }), plan('Say how old a chart is', 's2', 'Press the age to see when it was drawn', 1, { who: ['ux-principal'] }), plan('Turn an alert off', 't3', 'One button that fills the lower half', 1, { within: 'Tide alerts', voyage: 'tides' }), plan('Show the next tide', 't2', 'The whole row can be pressed', 1, { within: 'Tide alerts', voyage: 'tides', who: ['ux-principal'] }),
  quoted('Sea trial', PAGES.trial, 'Gloves on for at least half an hour.'), quoted('What offline charts must do', PAGES.must), quoted('Turning it on', PAGES.launch), quoted('Work under review', PAGES.pulls), ...DONE.map((name, n) => over(name, n % 4 === 3 ? 'Not checked' : 'Checked by a test'))]
const decisions = [
  d('old-charts', 'Charts', 'What happens to a chart once it is 90 days old?', [r('Hide a chart once it is 90 days old.', 74, 'the quiz for First sailors'), r('Never hide a chart because it is old. Say how old it is, in words.', 11, 'the quiz for Harbor charts', HC)],
    [rule('A chart over 90 days still opens', seen('The old charts test passed 2 hours ago on pull request 217.'), { revision: 2, of: 0, next: 'A chart of any age still opens' }), rule('A chart over 90 days says its age in words', seen('The chart age test passed 2 hours ago on pull request 217.'), { revision: 2, of: 1, next: 'A chart over 90 days says its age in days' }),
      plan('Say how old a chart is', 's2', 'Put the age under the chart’s name, in words', 2, { who: ['ux-principal'], of: 1 }), change(217, 'Say in words when a chart is old', ['ux-principal'], 'Changes asked', 'Its age in months, in place of a date', 2, { of: 1 }),
      quoted('What offline charts must do', PAGES.must, 'Harbor’s charts have to work at sea.'), quoted('Sea trial', PAGES.trial, 'so bring one from last summer.'), over('First sailors')], { why: 'A sailor with an old chart is safer than one with no chart.', parts: ['Never hide a chart because it is old.', 'Say how old it is, in words.'] }),
  d('tiles-kept', 'Downloads', 'How long are tiles kept?', [r('Tiles are kept for fourteen days.', 74, 'the quiz for First sailors'), r('Tiles are kept for thirty days.', 2, 'the quiz for Harbor charts', HC)],
    [rule('No tile is removed before 14 days', seen('The tile test passed an hour ago on pull request 218.'), { next: 'No tile is removed before 30 days' }), plan('Keep the tiles', 's1', 'Remove a tile on day thirty-one, never sooner', 2), change(218, 'Keep chart tiles for thirty days', ['engineer'], 'Waiting for review', 'Tiles now go on day thirty-one', 2), over('First sailors', 'Checked by a test')]),
  d('wifi-only', 'Downloads', 'When may charts download?', [r('Only on Wi-Fi. Never use mobile data, even when it’s fast.', 40, 'the quiz for First sailors')],
    [rule('Downloads never use mobile data', { is: 'broken', seen: true, by: 'pull request 213', words: 'The mobile data test failed 20 minutes ago. A chart started to download on 5G.' }, { next: 'Only tide times may use mobile data', of: 1 }), change(213, 'Hold downloads until Wi-Fi is back', ['engineer'], 'Draft', 'A download waits when Wi-Fi drops', 1, { of: 0 }), plan('Ask before a download', 's3', 'Ask first, and only on Wi-Fi', 1, { who: [], state: 'Queued', of: 0 }), quoted('Turning it on', PAGES.launch, 'everyone gets them.'), over('First sailors', 'Checked by a test')],
    { sign: { words: CLASH, why: SEEN, other: 'tide-times', ...SETTLE } }),
  d('tide-times', 'Alerts', 'Where do tide times update?', [r('Get the tide times wherever the boat is, on mobile data too.', 3, 'the quiz for Tide alerts', TA)],
    [plan('Fetch the tide times', 't1', 'Fetch the next two days on any connection', 1, { within: 'Tide alerts', voyage: 'tides' })], { sign: { words: CLASH, why: SEEN, other: 'wifi-only', ...SETTLE } }),
  d('works-offline', 'Charts', 'What must work with no signal?', [r('Every chart somebody has opened once opens again with no signal.', 74, 'the quiz for First sailors')],
    [rule('Charts open with no signal', { is: 'old', by: '3 Dec', words: 'The no-signal test passed then, and three changes have been made since.' }), change(216, 'Carry on a download after a lost network', ['engineer'], 'Waiting for review', 'A chart half downloaded still opens'), { ...plan('Open every chart with no signal', 's0'), done: 'Inspector said it’s kept', by: 'inspector' }, over('First sailors')]),
  d('two-gigabytes', 'Downloads', 'How much room may charts take?', [r('All the charts together fit in two gigabytes.', 60)], [rule('All charts fit in two gigabytes', told('They added up the charts in “Keep the tiles” on 21 Dec: 1.6 GB.'), { by: 'inspector' }), plan('Keep the tiles', 's1', 'Pack the tiles so all charts fit in 2 GB')]),
  d('two-seconds', 'Charts', 'How fast must a chart open?', [r('Under two seconds, on the oldest iPad we support.', 58)], [rule('A chart opens in two seconds', { ...told('They ran the opening test on pull request 215 and say it took 1.7 seconds.'), on: 215 }, { by: 'inspector' }), change(215, 'Measure opening time on the oldest iPad', ['engineer', 'inspector'], 'Approved', 'Time every chart from tap to drawn')]),
  d('no-accounts', 'Privacy', 'Does a sailor need an account?', [r('No accounts. You open the app and it works.', 74, 'the quiz for First sailors')], [rule('The app opens and works with no account', seen('The first-open test passed yesterday on pull request 209.')), over('First sailors', 'Checked by a test')]),
  d('no-tracking', 'Privacy', 'What do we learn about the people who use it?', [r('We don’t track anybody. If it crashes, ask before sending anything.', 73)], [rule('No tracking code in the app', seen('The privacy test passed 2 hours ago on pull request 217.'), { of: 0 })], { parts: ['We don’t track anybody.', 'If it crashes, ask before sending anything.'] }),
  d('position-stays', 'Privacy', 'Where does somebody’s position go?', [r('A boat’s position never leaves the phone.', 73)], [plan('Fetch the tide times', 't1', 'Send the harbour’s name, never the position', 1, { within: 'Tide alerts', voyage: 'tides' }), over('First sailors')]),
  d('sunlight', 'Design', 'Where will it be read?', [r('In full sun, with wet hands. If it doesn’t work there it doesn’t work.', 66)], [change(211, 'Raise label contrast for sunlight', ['ux-principal'], 'Waiting for review', 'Darker labels on pale water'), quoted('Sea trial', PAGES.trial)]),
  d('big-buttons', 'Design', 'How big are the buttons?', [r('Big enough for a glove.', 66)], GLOVES),
  d('no-red', 'Design', 'How is danger shown?', [r('Red is for danger and nothing else.', 52)], [rule('Red only marks danger', seen('The colour test passed 2 hours ago on pull request 217.'))]),
  d('plain-words', 'Design', 'How does the app talk?', [r('Say it like you’d say it on the dock.', 52)], []),
  d('night', 'Design', 'Is there a night view?', [r('A night view that keeps your eyes used to the dark.', 33)], [], {}),
  d('share-picture', 'Charts', 'Can somebody share a chart?', [r('As a picture. Nobody should need the app to see it.', 30)], []),
  d('metres', 'Charts', 'Feet or metres?', [r('Metres, unless the phone is set to feet.', 45)], []),
  d('old-ipads', 'Release', 'Which iPads do we support?', [r('Anything that runs iPadOS 17.', 58)], [rule('Builds for iPadOS 17', seen('The build passed 2 hours ago on pull request 217.'))], { sign: { words: 'Drawing the smaller tiles needs iPadOS 18. Kept as it is, older iPads go on using the large ones.', why: 'Seen when you approved the goal for Harbor charts, 11 Dec.' } }),
  d('friends-first', 'Release', 'Who gets it first?', [r('The twelve people from the sailing club, for two weeks.', 20)], []),
  d('friday', 'Release', 'When do we release?', [r('Never on a Friday.', 49)], [rule('No release on a Friday', undefined, { when: 'First mate looks before each release.', by: 'first-mate' })]),
  d('free', 'Money', 'What does it cost?', [r('Free for one harbour. Ten euros a year for all of them.', 28)], []),
  d('no-ads', 'Money', 'Are there ads?', [r('No ads. Not even ours.', 70)], []),
  d('alerts-quiet', 'Alerts', 'How does an alert sound?', [r('One short sound. Then it waits.', 3, 'the quiz for Tide alerts', TA)], []),
  d('alerts-hour', 'Alerts', 'How early does a tide alert come?', [r('An hour before the tide turns, not at the turn.', 3, 'the quiz for Tide alerts', TA)], []),
  d('paper', 'Charts', 'Can this replace paper charts?', [r('No, and the app says so the first time you open it.', 64, 'a conversation with First mate', { by: 'First mate' })], [quoted('What offline charts must do', PAGES.must)]),
  d('auto-update', 'Downloads', 'Do charts update by themselves?', [r('Update every chart every night.', 74)], [], { replacedBy: 'wifi-only' }),
  d('weather', 'Alerts', 'Do we show the weather?', [r('Show the wind on the chart.', 72)], [], { ended: back(35) }),
]
decisions.find(x => x.id === 'wifi-only').replaces = 'auto-update'
const drafted = [
  { id: 'dd_redraw', words: 'A chart redraws at most once a second while the boat moves.', question: 'How often may a chart redraw?', by: 'Engineer', where: 'Harbor charts' },
  { id: 'dd_log', words: 'I want to see how the battery does on a whole day out before anybody else gets it.', question: 'What must be true before the sailing club gets it?', where: 'your conversation with First mate, yesterday' },
]
const found = (line, words, question, more = {}) => ({ line, words, question, ...more })
const recorded = [
  { name: 'Names', area: 'Design', found: [found(12, 'It’s called Harbor. Not Harbour, not Harbor App.', 'What is it called?'), found(14, 'Charts have the name on the paper chart.', 'What is a chart called?')] },
  { name: 'Downloading', area: 'Downloads', found: [found(21, 'Show how big a download is before it starts.', 'What does somebody see before a download?'), found(23, 'Three downloads at once, at most.', 'How many downloads run at once?', { clash: { line: 58, words: 'One download at a time.' } }), found(26, 'If a download breaks off, carry on from there.', 'What happens to a download that breaks off?', { by: 'Engineer' })] },
  { name: 'On the boat', area: 'Charts', found: [found(35, 'North is up unless you turn it.', 'Which way is up?'), found(37, 'The boat is always on the screen.', 'What happens when the boat leaves the screen?'), found(41, 'Don’t zoom by yourself. I hate that.', 'Does the chart zoom by itself?'), found(44, 'Depth in the smallest type is still readable at arm’s length.', 'How small may a depth be?')] },
]
// The Pages quote two of them.
pages.find(p => p.page === PAGES.must).paragraphs.splice(1, 0, text('p_dq1', '[Never hide a chart because it is old. Say how old it is, in words.](marlotte:decision/old-charts)'))
pages.find(p => p.page === PAGES.trial).paragraphs.unshift(text('p_dq0', 'We go out past the breakwater on 9 January with four phones and the oldest iPad. Each chart must say how old it is, so bring one from last summer.'), text('p_dq2', '[Never hide a chart because it is old. Say how old it is, in words.](marlotte:decision/old-charts)'), text('p_dq3', 'Everybody notes what they couldn’t read. Gloves on for at least half an hour.'))
pages.find(p => p.page === PAGES.launch).paragraphs.push(text('p_dq4', '[Only on Wi-Fi. Never use mobile data, even when it’s fast.](marlotte:decision/wifi-only)'))
databases.push({ id: 'db_dec', name: 'Decisions', page: '', thing: 'decision', source: null, offers: [], rows: [],
  fields: [{ id: 'title', name: 'Decision', kind: 'title' }, { id: 'area', name: 'Area', kind: 'choice', options: ['Charts', 'Downloads', 'Design', 'Privacy', 'Alerts', 'Release', 'Money'].map((name, n) => ({ name, tone: ['execution', 'success', 'coordination', 'muted', 'attention', 'muted', 'muted'][n] })) },
    { id: 'state', name: 'Is it kept?', kind: 'state', options: [] }, { id: 'follows', name: 'Used by', kind: 'text' }, { id: 'day', name: 'Decided', kind: 'date' }, { id: 'question', name: 'Question', kind: 'text' }, { id: 'look', name: 'Worth a look', kind: 'choice', options: [{ name: 'Yes', tone: 'attention' }] }],
  views: [{ id: 'vw_all', name: 'All', layout: 'table', fields: ['title', 'state', 'follows', 'area', 'day'], filters: [] },
    { id: 'vw_area', name: 'By area', layout: 'table', fields: ['title', 'state', 'follows', 'day'], filters: [], group: 'area' },
    { id: 'vw_kept', name: 'Kept or not', layout: 'table', fields: ['title', 'follows', 'area', 'day'], filters: [], group: 'state' },
    { id: 'vw_look', name: 'Worth a look', layout: 'table', fields: ['title', 'state', 'follows', 'day'], filters: [{ field: 'look', is: ['Yes'] }] }] })
