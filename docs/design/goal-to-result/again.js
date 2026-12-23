// Later goals, once a Ship has decisions. One that something suggests no longer fits is asked about again, inside the quiz. Planned; none of it exists today.

// A later goal is a board of its own: the same screens, with other content. `again` marks a question about an earlier decision.
// `sign` is what suggests it may not fit. `by: 'mate'` is First mate's opinion, so nothing but the question shows it.
// `note` is a reason First mate took from the quiz, and `why` one the owner wrote. Neither is made up when there is none.
window.W = {}
// `L` is everything he has said about a decision, in order: what held before (`from`), what held after (`to`), and the answer itself. An ended decision holds nothing.
window.L = {}
const asks = (title, sign, keep, to, end, more = {}) => ({ again: true, title, sign, to, ...more, options: [
  { id: 'keep', title: 'Keep it', text: keep, rec: more.rec === 'keep' }, { id: 'change', title: 'Change it', text: `First mate suggests ${to.brief}.`, rec: more.rec !== 'keep' }, { id: 'end', title: 'It no longer applies', text: end }] })
const after2 = (on, before = ' ', then = '') => place(on) ? before + place(on) + then : ''
const one = (title, why, options) => ({ title, why, options: options.map(([id, title, text, saves, place], i) => ({ id, title, text, saves, place, rec: !i })) })
const task = (id, title, outcome, who, needs = []) => ({ id, title, who, needs, get outcome() { return typeof outcome === 'function' ? outcome() : outcome } })
const past = (q, text, said, from, more = {}) => ({ choice: true, q, text, said, chose: true, from, at: 'Mar 2', how: 'Quiz', used: [[from, 'finished']], ...more })
const old = (list, more) => Object.fromEntries(Object.entries(list).map(([id, d]) => [id, { ...d, used: d.used.map(([name]) => [name, 'finished']), ...more?.[id] }]))
const [reminders1, issue1] = [studio.voyage, garden.voyage]
const waitlist = 'Tell the waiting list'
const known = {
  studio: { ...old(studio.decided, { quiet: { used: [[reminders1, 'finished'], [waitlist, 'going']] } }),
    who: past('Who should get a reminder?', 'Everyone with a class gets reminders.', 'Everyone with a class', reminders1, { note: 'Students can turn it off.' }),
    how: past('How should it arrive?', 'Reminders arrive on the lock screen.', 'On the lock screen', reminders1, { note: 'Free. Students need the app.', place: 'on the lock screen', used: [[reminders1, 'finished'], [waitlist, 'going']] }),
    classes: past('Which classes should send one?', 'Drop-in classes and courses send reminders.', 'Drop-in classes and courses', reminders1) },
  garden: { ...old(garden.decided),
    who: past('Who is this issue for?', 'The issue is for every member.', 'Every member', issue1, { note: 'They know the club already.' }),
    how: past('How should it arrive?', 'The issue arrives on paper.', 'On paper', issue1, { why: 'Not everyone reads email.', place: 'on paper' }) },
}
const lockAgain = asks('Should reminders still arrive on the lock screen?', 'Since April 14, students can also book on the website. They may not have the app.', 'Students without the app won’t see them.',
  { brief: 'email', options: [{ id: 'mail', title: 'By email', rec: true, text: 'Free. Every booking has one.', saves: 'Reminders arrive by email.', place: 'by email' }, { id: 'text', title: 'As a text message', text: 'About 4¢ each. Needs a phone number.', saves: 'Reminders arrive as text messages.', place: 'as a text message' }] },
  'First mate chooses for each plan and tells you.', { then: { place: 'by email', says: 'These reminders arrive by email.' } })
const paperAgain = asks('Should the issue still arrive on paper?', 'Since May 12, the library charges for printing, about €40 an issue.', 'Each issue costs about €40.',
  { brief: 'email, and paper for those who ask', options: [{ id: 'both', title: 'By email, and on paper for those who ask', rec: true, text: 'About €8 an issue.', saves: 'The issue arrives by email, and on paper for members who ask.', place: 'by email, and on paper for members who ask' }, { id: 'mail', title: 'Only by email', text: 'Free. Some members would miss it.', saves: 'The issue arrives by email.', place: 'by email' }] },
  'First mate chooses for each issue and tells you.', { then: { place: 'by email', says: 'This issue arrives by email.' } })
const goals = {
  studio: {
    none: { voyage: 'Show the places left', goal: 'Show how many places are left in each class.', path: ['when', 'seen'], quiz: {
      when: one('When should it show?', 'This decides what step 1 shows.', [['always', 'Always', 'Students can plan ahead.', 'The places left always show.', 'on every class'], ['few', 'When three or fewer are left', 'Less to read.', 'The places left show when three or fewer are left.', 'when three or fewer are left']]),
      seen: one('Who should see it?', 'This decides which pages change.', [['all', 'Everyone', 'New students see it too.', 'Everyone sees the places left.', 'to everyone'], ['mine', 'Only students who are signed in', 'Quieter for visitors.', 'Only students who are signed in see the places left.', 'to students who are signed in']]) },
    steps: [task('setting', 'Show the places left', () => `The number shows${after2('when')}${after2('seen', ', ')}.${own('when', 'seen')}`, 'carpenter'), task('fresh', 'Keep it up to date', 'It changes as soon as someone books or cancels.', 'carpenter', ['setting']), task('try', 'Test and review it', 'Crew who didn’t build it book the last place.', 'surveyor', ['fresh'])],
    ruleSteps: { setting: ['price'], try: ['price', 'names'] }, reach: { when: ['setting'], seen: ['setting'] }, redo: { setting: 'Change the number' }, says: ['The plan for places left is ready for you.', 'Students see how many places are left.', 'Showing the places left is under way.'] },
    one: { voyage: 'Remind students to pay', goal: 'Remind students to pay before their first class.', path: ['how', 'when'], quiz: { how: lockAgain,
      when: one('When should it arrive?', 'This decides when step 1 sends it.', [['three', 'Three days before', 'Time to pay or ask.', 'Payment reminders arrive three days before the first class.', 'three days before the first class'], ['day', 'The day before', 'Closer, and easier to miss.', 'Payment reminders arrive the day before the first class.', 'the day before the first class']]) },
    steps: [task('setting', 'Send the payment reminder', () => `It arrives ${arrivesBy('how')}${after2('when')}.${ownWay('how')}${own('when')}`, 'carpenter'), task('paid', 'Leave out students who have paid', 'Nobody is asked twice.', 'carpenter', ['setting']), task('try', 'Test and review it', 'Crew who didn’t build it use it as a student would.', 'surveyor', ['paid'])],
    ruleSteps: { setting: ['length', 'quiet'], try: ['length', 'quiet', 'names'] }, uses: ['how'], reach: { how: ['setting'], when: ['setting'] }, redo: { setting: 'Change the payment reminder' }, says: ['The plan for payment reminders is ready for you.', 'Students are reminded to pay before their first class.', 'The payment reminder is under way.'] },
    several: { voyage: 'Tell students a class is cancelled', goal: 'Tell students right away when a class is cancelled.', path: ['quiet', 'how', 'also'], quiz: {
      quiet: asks('Should a cancelled class still wait until 8 AM?', 'I think this goal goes against your rule: no messages before 8 AM or after 9 PM. A 7 AM class can be cancelled at 6 AM.', 'Some students would hear too late.', { brief: 'letting cancelled classes through', words: 'No messages before 8 AM or after 9 PM, except about a cancelled class.' }, 'Any message can go out at any hour.', { by: 'mate' }),
      how: lockAgain,
      also: one('Who else should be told?', 'This decides who step 1 tells.', [['teacher', 'The teacher', 'So they don’t travel in.', 'The teacher is told when a class is cancelled.', 'The teacher is told too.'], ['nobody', 'Nobody else', 'The front desk calls the teacher.', 'Only students are told when a class is cancelled.', '']]),
      length: asks('Is 120 characters still the right limit?', 'You’ve allowed a longer reminder 3 times since March.', 'You’ll be asked each time one is longer.', { brief: '160', limit: '160', text: 'All three would have fit in 160.' }, 'Reminders can be any length.'),
      fields: asks('Should this rule allow phone numbers?', 'On April 20 you decided to keep phone numbers too. This rule still leaves them out.', 'Phone numbers are left out.', { brief: 'adding phone numbers', words: 'Keep only names, emails and phone numbers from a class list.' }, 'Anything in the file can be kept.') },
    steps: [task('setting', 'Send the message', () => `It arrives ${arrivesBy('how')} ${{ keep: 'between 8 AM and 9 PM', change: decidedOn('quiet') && Q.quiet.to ? 'at the hours your rule allows' : 'as soon as a class is cancelled', end: 'as soon as a class is cancelled' }[turn('quiet') || 'keep']}. ${place('also')}`.trim() + ownWay('how') + own('also'), 'carpenter'), task('link', 'Offer another class', 'The message links to classes with a place left.', 'carpenter', ['setting']), task('try', 'Test and review it', 'Crew who didn’t build it cancel a class.', 'surveyor', ['link'])],
    ruleSteps: { setting: ['length', 'quiet', 'names'], try: ['length', 'quiet', 'names'] }, uses: ['how'], reach: { quiet: ['setting'], how: ['setting'], also: ['setting'], length: ['setting'] }, redo: { setting: 'Change the message' }, says: ['The plan for cancelled classes is ready for you.', 'Students hear about a cancelled class in time.', 'The message is under way.'] },
  },
  garden: {
    none: { voyage: 'Make the open day poster', goal: 'Make a poster for the open day.', path: ['where', 'first'], quiz: {
      where: one('Where will it hang?', 'This decides how big it is.', [['indoors', 'In shops and the library', 'People read it up close.', 'The poster hangs in shops and the library.', 'for shops and the library'], ['street', 'On the street', 'It has to stand rain.', 'The poster hangs on the street.', 'for the street']]),
      first: one('What should people see first?', 'This decides the largest words.', [['date', 'The date', 'Nobody has to look for it.', 'The poster shows the date first.', 'the date'], ['plants', 'Free plants', 'It brings new people.', 'The poster shows the free plants first.', 'the free plants']]) },
    steps: [task('setting', 'Draw the poster', () => `One poster${after2('where')}${after2('first', ', with ', ' first')}.${own('where', 'first')}`, 'carpenter'), task('photo', 'Choose the photo', 'One photo from last year’s open day.', 'bosun', ['setting']), task('try', 'Read it through', 'Crew who didn’t draw it read it from across a room.', 'surveyor', ['photo'])],
    ruleSteps: { photo: ['lock'], try: ['names'] }, reach: { where: ['setting'], first: ['setting'] }, redo: { setting: 'Change the poster' }, says: ['The plan for the poster is ready for you.', 'A poster tells people about the open day.', 'Drawing the poster is under way.'] },
    one: { voyage: 'Send the summer issue', goal: 'Get the summer issue to members on the first Monday in June.', path: ['how', 'lead'], quiz: { how: paperAgain,
      lead: one('What should come first?', 'This decides which story opens the issue.', [['picnic', 'The picnic', 'Members need the date.', 'The summer issue opens with the picnic.', 'the picnic'], ['gardens', 'The open gardens', 'It has the best photos.', 'The summer issue opens with the open gardens.', 'the open gardens']]) },
    steps: [task('setting', 'Gather the stories', 'Four stories, each agreed with the member who sent it.', 'navigator'), task('write', 'Write the issue', () => `It arrives ${arrivesBy('how')}. ${after2('lead', 'It opens with ', '.')}`.trim() + ownWay('how') + own('lead'), 'carpenter', ['setting']), task('photo', 'Choose the photos', 'One photo for each story.', 'bosun', ['setting']), task('try', 'Read it through', 'Crew who didn’t write it read it as a member would.', 'surveyor', ['write', 'photo'])],
    ruleSteps: { setting: ['names'], write: ['length', 'everyone', 'names'], photo: ['lock'], try: ['length', 'names', 'quiet'] }, uses: ['how'], reach: { how: ['write'], lead: ['write'] }, redo: { write: 'Change the issue' }, says: ['The plan for the summer issue is ready for you.', 'The summer issue goes out on the first Monday in June.', 'Gathering the stories is under way.'] },
    several: { voyage: 'Send the harvest issue', goal: 'Get the harvest issue out before the supper on September 5.', path: ['quiet', 'how', 'lead'], quiz: {
      quiet: asks('Should this issue still wait for the first Monday?', 'I think this goal goes against your rule: send on the first Monday of the month. That is September 7, after the supper.', 'The issue arrives after the supper.', { brief: 'letting an issue go out earlier', words: 'Send on the first Monday of the month, or earlier when something happens before it.' }, 'Issues can go out on any day.', { by: 'mate' }),
      how: paperAgain,
      lead: one('What should come first?', 'This decides which story opens the issue.', [['supper', 'The supper', 'Members need the date.', 'The harvest issue opens with the supper.', 'the supper'], ['table', 'The harvest table', 'It thanks everyone who grew something.', 'The harvest issue opens with the harvest table.', 'the harvest table']]),
      names: asks('Should stories still use first names only?', 'You’ve accepted a full name 3 times since April.', 'You’ll be asked each time a story has one.', { brief: 'full names for members who ask', words: 'Use first names, unless a member asks for their full name.' }, 'Stories can use any name.'),
      price: asks('Should stories still have no adverts?', 'On July 3 you dropped the back page, where sponsors went.', 'Sponsors have no place in the issue.', { brief: 'thanking sponsors at the end', words: 'No adverts inside a story. Sponsors are thanked at the end.' }, 'Adverts can go anywhere.') },
    steps: [task('setting', 'Gather the stories', 'Four stories, each agreed with the member who sent it.', 'navigator'), task('write', 'Write the issue', () => `It arrives ${arrivesBy('how')}. ${after2('lead', 'It opens with ', '.')}`.trim() + ownWay('how') + own('lead'), 'carpenter', ['setting']), task('photo', 'Choose the photos', 'One photo for each story.', 'bosun', ['setting']), task('try', 'Read it and send it', () => ({ keep: 'It goes out on Monday, September 7.', change: Q.quiet?.to ? 'It goes out when your rule allows.' : 'It goes out by September 3, before the supper.', end: 'It goes out by September 3, before the supper.' })[turn('quiet') || 'keep'], 'surveyor', ['write', 'photo'])],
    ruleSteps: { setting: ['names'], write: ['length', 'everyone', 'names'], photo: ['lock'], try: ['length', 'names', 'quiet'] }, uses: ['how'], reach: { quiet: ['try'], how: ['write'], lead: ['write'], names: ['write'] }, redo: { write: 'Change the issue' }, says: ['The plan for the harvest issue is ready for you.', 'Members get the harvest issue.', 'Gathering the stories is under way.'] },
  },
}
const boards = {}
const laterBoard = (name, which) => boards[name + which] ||= makeBoard(name, which)
const makeBoard = (name, which) => {
  const g = goals[name][which], base = name === 'garden' ? garden : studio, [ready, line, first] = g.says
  return { ...base, ...g, other: name === 'garden' ? 'Label the beds' : waitlist, decided: known[name], plans: { 2: g.steps }, step: Object.fromEntries(g.steps.map(p => [p.id, p])),
    say: { start: 'Nothing is waiting for you.', ready, first, work: first, line, plan: line, note: `${['', '', '', 'Three', 'Four'][g.steps.length]} steps.`, read: name === 'garden' ? 'List what grows in each bed' : 'Write the message', words: 'Keep it short.' } }
}
const laterStates = { home: ['start', 'sent', 'question', 'resumed', 'plan', 'work', 'replan', 'newplan'], overview: ['none', 'question', 'plan', 'asked', 'approved', 'work', 'replan', 'newplan'], sitting: ['open', 'recording', 'recorded', 'nosave', 'offline'], quiz: ['open', 'reading', 'confirm', 'nosave', 'offline', 'done', 'loading', 'failed'], ship: ['open', 'detail', 'change', 'changed', 'nosave', 'offline', 'loading', 'failed'] }
const laterGoals = { '': 'The first', none: 'Later, nothing in doubt', one: 'Later, one in doubt', several: 'Later, several in doubt' }

// What the owner said about a decision this time: keep, change, end, or nothing yet.
const asked = id => !!S.later && !!quiz[id]?.again
const turn = id => asked(id) && Q[id]?.sent && !Q[id].skipped ? Q[id].picks[0] : ''
const ended = id => turn(id) === 'end'
// Only what a record shows marks a decision. First mate's opinion is a question and nothing more.
const doubtful = id => asked(id) && quiz[id].by !== 'mate' && !turn(id)
const passed = id => asked(id) && !!Q[id]?.sent && !!Q[id].skipped
const signOf = id => quiz[id].sign.replace(/^I think/, 'First mate thinks')
const toPick = id => quiz[id].to.options?.find(o => o.id === Q[id].pick)
const newText = id => { const { to } = quiz[id], a = Q[id], words = (a.to ?? '').trim(); return to.limit ? decided[id].text.replace(decided[id].value, words || to.limit) : to.words ? sentence(words || to.words) : (toPick(id) || a.pick !== 'own' && to.options[0])?.saves || sentence(words) }
// What was ended is whatever held just before, which may be an answer he gave today.
const textNow = id => turn(id) === 'change' ? newText(id) : ended(id) ? entry(id)?.from || decided[id].text : decided[id].text
const holdsNow = id => ended(id) ? '' : textNow(id)
// The entry behind the answers in use. The approved plan's can be older than the latest one.
const entry = id => (L[id] || []).findLast(x => !x.back && x.to === (ended(id) ? '' : turn(id) === 'change' ? newText(id) : decided[id].text))
const lastTo = id => L[id]?.length ? L[id].at(-1).to : decided[id].text
const track = () => {
  if (!S.later) return
  const add = (id, at) => { const last = L[id]?.at(-1), to = holdsNow(id); if (turn(id) && (!last || last.to !== to || !last.said)) (L[id] ||= []).push({ from: lastTo(id), to, at, said: true, answer: copy(Q[id]) }) }
  const all = Object.keys(decided).filter(asked)
  if (S.change) under(S.change.was, () => all.filter(id => !L[id]).forEach(id => add(id, Q[id]?.at || '9:08 AM')))
  under(S.editing ? S.editing.was : Q, () => all.forEach(id => add(id, waitingOn() && inUse(id) ? minute(S.change.base) : Q[id]?.at || '9:08 AM')))
}
// Keeping the approved plan puts its answers back, and the log says so.
const trackBack = () => under(S.change.was, () => S.change.on.filter(asked).forEach(id => { if (lastTo(id) !== holdsNow(id)) L[id].push({ from: lastTo(id), to: holdsNow(id), at: pressedAt('renew'), said: !!turn(id), back: true, ended: ended(id) && textNow(id) }) }))
const kind = x => !x.to ? 'end' : x.from === x.to ? 'keep' : 'change'
const logLine = x => x.back ? `You kept the approved plan. ${x.to ? `Back to: ${x.to}` : `This no longer applies again: ${x.ended}`}` : { keep: `You kept: ${x.to}`, change: `You changed: ${x.to} ${x.from ? `Before: ${x.from}` : 'Before, it no longer applied.'}`, end: `You ended: ${x.from}` }[kind(x)]
const did = id => entry(id) ? kind(entry(id)) : turn(id)
// The answer whose words are on screen: his new one, or the one he ended if he gave it today.
const gave = id => turn(id) === 'change' ? Q[id] : ended(id) ? L[id]?.slice(0, L[id].indexOf(entry(id))).findLast(x => !x.back && x.to === entry(id).from && x.answer.picks[0] === 'change')?.answer : undefined
const asGiven = (id, draws) => under({ ...Q, [id]: gave(id) }, draws)
const since = id => { const x = L[id]?.at(-1); return !x || x.back || x.to === holdsNow(id) && (turn(id) || !x.said) ? '' : ({ keep: 'You have since kept it.', change: `You have since changed it to: ${x.to}`, end: 'You have since ended it.' })[kind(x)] }
const arrivesBy = id => ({ change: () => (toPick(id) || Q[id].pick !== 'own' && quiz[id].to.options[0])?.place || 'the way you wrote', end: () => quiz[id].then.place })[turn(id)]?.() || decided[id].place
const ownWay = id => turn(id) === 'change' && Q[id].pick === 'own' ? ' ' + newText(id) : ''
const outcomeOf = id => ({ keep: 'Kept', change: 'Changed', end: 'No longer applies' })[did(id)]
const didTo = id => ({ keep: 'You kept this', change: 'You changed this', end: 'You ended this' })[did(id)]
const planNow = () => !!A.plan2?.sent && A.plan2.choice === 'accept'
const inUse = id => path.includes(id) && !quiz[id].again || goals[S.ship][S.later].uses?.includes(id) || Object.values(ruleSteps).flat().includes(id)
const going = id => decided[id].used.filter(([, how]) => how === 'going').map(([name]) => `“${name}”`)
// What work is held to. Keeping a decision, or not having answered, leaves that as it was.
const force = id => !asked(id) ? now(id) : ended(id) ? 'no longer applies' : textNow(id)
const answers = () => S.later ? Object.keys(quiz).filter(inUse) : path
const accepts = id => { const { to } = quiz[id], words = (Q[id].to ?? '').trim(); return !to.options && (!words || words === (to.limit || to.words)) }
const sayAgain = id => entry(id) ? logLine(entry(id)) : `Still followed: ${decided[id].text}`

// The question. What changed comes first, because it is why he is asked, then what he said last time.
planning.again = (top, last) => {
  const on = S.on, q = quiz[on], a = answerOf(on), d = decided[on], pick = a.picks[0], own = (W[on] ?? d.why) || '', reason = own ? `Why: “${e(own)}”` : d.note && W[on] === undefined ? `First mate’s note: ${e(d.note)}` : ''
  const which = () => `<fieldset class="which" aria-label="Change it to">${q.to.options ? [...q.to.options, { id: 'own', title: 'Something else' }].map(o => `<label><input type="radio" name="to" value="${o.id}" ${a.pick === o.id ? 'checked' : ''}><span><span class="name">${o.title}${o.rec ? ' <small data-recommended>Recommended</small>' : ''}</span>${o.text ? `<span class="about">${o.text}</span>` : ''}</span></label>`).join('') : ''}
    ${q.to.limit ? `<p class="limit"><input id="to" inputmode="numeric" aria-label="New limit" value="${e(a.to ?? q.to.limit)}"><span>${d.unit}</span></p><p class="hint">${q.to.text}</p>` : q.to.words || a.pick === 'own' ? `<textarea id="to" class="short" rows="1" aria-label="${q.to.words ? 'New rule' : 'In your words'}">${e(a.to ?? q.to.words ?? '')}</textarea>${q.to.words ? '<p class="hint">First mate’s wording. Change it if you like.</p>' : ''}` : ''}</fieldset>`
  const option = o => `<label data-option><input type="radio" name="pick" value="${o.id}" ${pick === o.id ? 'checked' : ''}><span><span class="name">${o.title}${o.rec ? ' <small data-recommended>Recommended</small>' : ''}</span>${o.text ? `<span class="about">${o.text}</span>` : ''}</span></label>${o.id === 'change' && pick === 'change' ? which() : ''}`
  // What saving this would do to the plan as it stands, so the words and what then happens can't differ.
  const was = S.editing ? S.editing.was : Q, differs = !!pick && under({ ...Q, [on]: { ...a, sent: true, skipped: false } }, () => force(on)) !== under(S.editing ? was : { ...Q, [on]: { ...a, sent: false } }, () => force(on))
  const busy = pick !== 'keep' && differs && going(on).length ? ` First mate will ask about ${going(on)} too.` : '', plan = S.editing?.warn && differs ? ' ' + S.editing.warn : ''
  const then = pick ? { keep: 'This question won’t come back unless something else changes.', change: ruleReach, end: 'Later work won’t follow it. Finished work stays.' }[pick] + busy + plan : ''
  return `${top(q.title, q.sign)}<div class="yours"><small>${d.chose ? 'You chose' : 'You wrote'}, ${d.at}, for “${d.from}”</small>${d.chose ? `<span>${e(d.said)}</span>` : `<q>${e(d.said)}</q>`}${reason ? `<small>${reason}</small>` : ''}${lastTo(on) === d.text ? '' : lastTo(on) ? `<small>You changed it today</small><span>${e(lastTo(on))}</span>` : '<small>You ended it today.</small>'}</div>
  <form class="answer" aria-label="Your answer"><fieldset class="options"><legend class="visually-hidden">${q.title}</legend>${q.options.map(o => option(o.id === 'keep' && lastTo(on) !== d.text ? { ...o, title: 'Go back to the first answer' } : o)).join('')}</fieldset>
    ${pick ? `<label for="why" class="words">Why? <small>Optional</small></label><textarea id="why" class="short" rows="1">${e(a.words)}</textarea>` : ''}</form>
    <div class="foot">${S.status === 'nosave' ? '<p class="refused" id="said" tabindex="-1" role="alert"><strong>Not saved.</strong> Your answer is still here. Try again.</p>' : ''}${then ? `<span class="hint saves">${then}</span>` : ''}${act('next', (a.sent || !path.includes(on) ? 'Save' : last ? 'Finish' : 'Next') + key('⌘↵'), 'primary', `${pick ? '' : 'aria-disabled="true"'} aria-describedby="missing"`)}${S.editing ? go(S.editing.quiz ? left()[0] ? 'quiz/open?on=' + left()[0] : 'quiz/done' : 'ship/detail?on=' + on, 'Cancel', 'quiet') : act('skip', 'Skip', 'quiet')}${go('out:Discussion', 'Discuss', 'quiet')}<span class="hint" id="missing" role="status"></span></div>`
}
planning.nextAgain = () => {
  const on = S.on, a = answerOf(on), { to } = quiz[on], pick = a.picks[0], words = (a.to ?? to.limit ?? to.words ?? '').trim()
  const no = (text, at) => { $('#missing').textContent = text; $(at)?.focus() }
  if (!pick) return no('Choose one or skip.', '.options input')
  if (pick === 'change') {
    if (to.options && !a.pick) return no('Choose what to change it to.', '.which input')
    if ((!to.options || a.pick === 'own') && !words) return no(to.limit ? 'Write a limit.' : 'Write what it should be.', '#to')
    if (to.limit && !/^[1-9][\d,]*$/.test(words)) return no('Write a number.', '#to')
    if (words && [decided[on].value, decided[on].text].includes(words)) { if (lastTo(on) === decided[on].text) return no('Nothing has changed.', '#to'); a.picks = ['keep'] }
  }
  a.sent = true; a.skipped = false
  if (pick !== 'keep' || a.words.trim()) { const x = L[on]?.at(-1); if (x?.answer && W[on] !== undefined) x.answer.words = W[on]; delete W[on] }
  if (S.editing) return planning.saveChange()
  path.includes(on) ? onward(on) : move('ship/detail?on=' + on)
}
// The answers as they were are kept until this one is saved, so Cancel and leaving change nothing.
const planWarning = on => !inUse(on) || /^overview\/(none|question)\b/.test(S.onNow) ? '' : planNow() ? warning(on) : 'The plan waiting for you changes with it.'
planning.act.look = () => { const on = S.on; S.editing = { was: copy(Q), why: W[on], warn: planWarning(on), now: S.onNow, home: S.homeTo, on }; move('quiz/open?on=' + on) }
planning.saveLater = () => {
  const { was, now: from, on, quiz: inQuiz } = S.editing, same = force(on) === under(was, () => force(on))
  S.editing = undefined; S.onNow = from
  if (inQuiz) return onward(on)
  Q[on].at = waitingOn() && inUse(on) ? minute(S.change.base) : planNow() ? '9:46 AM' : '9:35 AM'
  if (same || !planNow() || !inUse(on)) { if (S.change) S.change.was[on] = copy(Q[on]); return move('ship/detail?on=' + on) }
  return was
}
// Another Voyage under way that follows a decision he has changed or ended. It keeps its plan until he says.
// He is asked once this Voyage's plan is approved with the new answer, so nothing he records is undone by keeping the approved plan.
// `othersSaid` is what he last recorded, and `about` the answers it was given for. A newer answer asks again and names the old one.
const othersAbout = () => Object.keys(decided).filter(id => going(id).length).map(id => asked(id) ? force(id) : '').join('|')
const settled2 = draws => waitingOn() ? under(S.change.was, draws) : draws()
const othersPending = () => S.later && (!planNow() || settled2(othersAbout) !== othersAbout())
const othersAsk = () => S.later && A.othersSaid?.about !== othersAbout() && (moved().length > 0 || !!A.othersSaid && A.othersSaid.choice !== 'no')
const othersOpen = () => !othersPending() && (othersAsk() || !!A.othersSaid)
const othersKeep = (choice = 'words') => { const last = A.othersSaid, about = othersAbout(); A.othersSaid = last?.about === about ? { ...last, choice } : { choice, about, last: last && last.choice } }
const othersEarlier = () => { const s = A.othersSaid, last = !s ? undefined : s.about === othersAbout() ? s.last : s.choice; return last === undefined ? '' : ` Earlier you ${{ yes: 'chose to change its plan', no: 'chose to keep its plan' }[last] || 'answered this in your words'}.` }
const moved = () => S.later ? Object.keys(decided).filter(id => ['change', 'end'].includes(turn(id)) && going(id).length) : []
const othersSince = () => S.change?.approved ? later(minute(S.change.base), 10) : moved().some(id => Q[id].at === '9:46 AM') ? '9:47 AM' : '9:41 AM'
const othersSpec = () => ({ title: moved().length ? `Change “${waitlist}” too?` : `Still change “${waitlist}”?`, since: othersSince(), voyage: waitlist, options: [
  { id: 'yes', title: 'Change its plan', rec: moved().length > 0, text: `First mate makes a new plan for you to approve. “Write the message” ${othersHeld() ? 'stays' : 'goes'} on hold until you decide.` },
  { id: 'no', title: 'Keep its plan', rec: !moved().length, text: moved().length ? 'It finishes as approved.' : '“Write the message” carries on.' }], done: () => `Recorded at ${pressedAt('others')}. First mate has your answer.` })
const othersLead = () => (moved().length ? `${moved().map(sayAgain).join(' ')} Its approved plan follows: ${moved().map(id => decided[id].text).join(' ')}` : `${Object.keys(decided).filter(id => going(id).length && turn(id)).map(sayAgain).join(' ')} Its approved plan already follows this.`) + othersEarlier()
const othersWaiting = () => othersAsk() && !othersPending() ? [{ title: othersSpec().title, from: waitlist, since: othersSince(), rec: moved().length ? 'changing its plan' : 'keeping its plan', go: 'sitting/open?on=others' }] : []
const othersHeld = () => S.later && A.othersSaid?.choice === 'yes'
const othersStand = () => `${othersHeld() ? 'On hold' : 'Under way'}. ${othersPending() && othersAsk() ? `First mate asks about its plan once ${planNow() ? 'the new plan' : 'this plan'} is approved` : othersAsk() ? 'First mate asks you about its plan' : othersHeld() ? 'New plan on the way' : A.othersSaid?.choice === 'no' ? 'It finishes as approved' : 'First mate has your words'}`
// Where this Voyage stands while he is looking at something else.
const laterPlace = screen => `${screen}/${!planNow() ? 'plan' : waitingOn() ? (S.change.ready ? 'newplan' : 'replan') : 'work'}${S.change?.approved ? '?plan=' + S.change.next : ''}`
document.addEventListener('change', event => {
  const { name, value } = event.target
  if (name !== 'to') return
  answerOf(S.on).pick = value; S.focus = value === 'own' ? '#to' : `.which [value=${value}]`; draw()
})
document.addEventListener('input', event => {
  const { id, value } = event.target
  if (id === 'to') answerOf(S.on).to = value
  if (id === 'why') answerOf(S.on).words = value
  if (id === 'reason') S.reason = value
  if (['to', 'why'].includes(id)) $('#missing').textContent = ''
})

// The reason kept with a decision. First mate's note repeats what the quiz said about the chosen answer, word for word. Without that there is none.
const mine = id => W[id] ?? ((turn(id) && Q[id].words.trim()) || (gave(id) ? gave(id).words.trim() : S.later && decided[id]?.why) || '')
const noteOf = id => gave(id) ? asGiven(id, () => toPick(id)?.text) || '' : S.later && decided[id] ? decided[id].note || '' : !quiz[id] || quiz[id].several || !decidedOn(id) ? '' : chose(id)[0]?.text || ''
const whyOf = id => mine(id) || (W[id] === undefined || W[id] === noteOf(id) ? noteOf(id) : '')
const whyRow = id => `<dt>Why</dt><dd>${S.reasoning === id ? `<form class="answer reason" aria-label="Why"><textarea id="reason" class="short" rows="1" aria-label="Why">${e(S.reason)}</textarea><p>${act('keepWhy', 'Save', 'primary')}${act('dropWhy', 'Cancel', 'quiet')}</p></form>` : mine(id) ? `${quote(mine(id))}<p>${act('why', 'Edit', 'link', 'aria-label="Edit why"')}</p>` : whyOf(id) ? `<p>${e(whyOf(id))}</p><p><small>First mate’s note from the quiz.</small> ${act('why', 'Edit', 'link', 'aria-label="Edit why"')}</p>` : act('why', 'Add why', 'link')}</dd>`
planning.act.why = () => { S.reasoning = S.on; S.reason = whyOf(S.on); S.focus = '#reason'; draw() }
// Saving First mate's note unchanged leaves it First mate's.
planning.act.keepWhy = () => { if (S.reason.trim() !== whyOf(S.on)) W[S.on] = S.reason.trim(); S.reasoning = ''; S.focus = '[data-act=why]'; draw() }
planning.act.dropWhy = () => { S.reasoning = ''; S.focus = '[data-act=why]'; draw() }

// On the plan: each earlier decision he looked at, and what he said. The Voyage lists the same under Decided.
const lookedAt = () => S.later ? Object.keys(quiz).filter(id => (turn(id) || passed(id)) && (path.includes(id) || inUse(id))) : []
const before2 = id => did(id) !== 'change' ? '' : entry(id)?.from === '' ? '. Before, it no longer applied.' : `. Before: ${entry(id)?.from || decided[id].text}`
const earlierDecisions = () => lookedAt().length ? `<section class="cites" aria-labelledby="earlier"><h2 id="earlier">Earlier decisions ${chip(lookedAt().length)}</h2><ul class="rulings stacked">${lookedAt().map(id => `<li>${go('ship/detail?on=' + id, e(textNow(id)), 'link')}<small>${passed(id) ? `<strong>You skipped this</strong>. Still followed, but it may no longer fit. ${signOf(id)}` : `<strong>${didTo(id)}</strong>${e(before2(id))}`}${since(id) ? `${/\.$/.test(before2(id)) || passed(id) ? '' : '.'} ${e(since(id))}` : ''}</small></li>`).join('')}</ul></section>` : ''
const decidedAgain = late => Object.keys(L).filter(id => path.includes(id) || inUse(id)).flatMap(id => L[id]).filter(x => ['9:08 AM', '9:35 AM'].includes(x.at) !== late).map(x => [e(logLine(x)), x.at])
const planDoubts = r => [...new Set([...planRules(r), ...(S.later && goals[S.ship][S.later].uses || [])])].filter(id => (doubtful(id) || passed(id)) && !since(id)).length
// The approved plan keeps the answers it was made from while a new one waits.
const asPlanned = (r, draws) => S.later && waitingOn() && r !== S.change.next ? under(S.change.was, draws) : draws()
const skippedAgain = () => S.later && path.some(passed) ? `<section aria-labelledby="skips"><h2 id="skips">You skipped</h2><ul class="rulings">${path.filter(passed).map(id => `<li><span>${e(decided[id].text)}</span><small>Still followed, but it may no longer fit. ${signOf(id)}</small></li>`).join('')}</ul></section>` : ''
const endedGuess = () => lookedAt().filter(id => ended(id) && quiz[id].then).map(id => quiz[id].then.says)

// In Decisions: what may no longer fit, what he has ended, and what still follows an answer he changed.
// The Voyages listed followed the first answer, which isn't always the one just before this.
const firstOnly = id => textNow(id) === decided[id].text || !entry(id) || (ended(id) ? !gave(id) : entry(id).from === decided[id].text)
const stillLine = id => { const n = ['change', 'end'].includes(turn(id)) ? going(id).length : 0; return n ? `${count(n, 'Voyage')} under way still ${n === 1 ? 'follows' : 'follow'} ${ended(id) && textNow(id) === decided[id].text ? 'it' : firstOnly(id) ? 'the earlier answer' : 'the first answer'}` : '' }
const rowAgain = (id, small) => `<li>${decided[id].choice ? `<small>${decided[id].q}</small>` : ''}${go('ship/detail?on=' + id, e(textNow(id)), 'link')}<small>${small}</small></li>`
const mayNotFit = has => { const list = Object.keys(decided).filter(id => doubtful(id) && has(id)); return list.length ? `<section class="kind" aria-labelledby="doubt"><h2 id="doubt">May no longer fit ${chip(list.length)}</h2><p class="hint">Still followed. First mate asks about two at most for each goal.</p><ul class="rulings">${list.map(id => rowAgain(id, quiz[id].sign)).join('')}</ul></section>` : '' }
const noLonger = has => { const list = Object.keys(decided).filter(id => ended(id) && has(id)); return list.length ? `<section class="kind" aria-labelledby="ended"><h2 id="ended">No longer apply ${chip(list.length)}</h2><ul class="rulings">${list.map(id => rowAgain(id, ['You ended this today', stillLine(id)].filter(Boolean).join(' · '))).join('')}</ul></section>` : '' }
const todays = id => ({ keep: 'You kept this today', change: ['You changed this today', stillLine(id)].filter(Boolean).join(' · ') })[did(id)] || ''
const pastChoices = has => S.later ? Object.keys(decided).filter(id => decided[id].choice && !ended(id) && !doubtful(id) && has(id)).map(id => rowAgain(id, todays(id))).join('') : ''

planning.laterDetail = (on, back) => {
  const d = decided[on], t = turn(on), fresh = !d, opts = fresh && chose(on)
  const title = fresh ? becomes(on) : textNow(on), eyebrow = fresh ? quiz[on].title : d.choice ? d.q : ''
  const list = (id, name, rows) => rows.length ? `<section aria-labelledby="${id}"><h2 id="${id}">${name}</h2><ul class="effects">${rows.map(([name, how]) => `<li><span>${name}</span><small>${how}</small></li>`).join('')}</ul></section>` : ''
  const here = fresh || inUse(on) ? [[voyage, waitingOn() ? (S.change.ready ? 'New plan waiting for you' : 'New plan on the way') : planNow() ? 'Plan approved' : 'Plan waiting for you']] : [], words = { finished: 'Finished', going: 'Under way' }
  const now = /^overview\/(none|question)\b/.test(S.onNow) ? [] : here
  const given = !fresh && !!gave(on), first = d && !firstOnly(on), x = d && entry(on), was = d && did(on) === 'change' && (x?.from === '' ? 'It no longer applied.' : x?.from || d.text)
  const said = given ? asGiven(on, () => toPick(on) ? ['You chose', toPick(on).title] : accepts(on) ? ['You accepted', `First mate’s suggestion: ${quiz[on].to.limit || quiz[on].to.words}`] : ['You wrote', Q[on].to]) : fresh ? [opts.length ? 'You chose' : 'You wrote', opts.length ? said2(on) : Q[on].words] : [d.chose ? 'You chose' : 'You wrote', d.said]
  // As for the first goal, a second change after a new plan is approved isn't drawn.
  const open = !(S.change?.approved && inUse(on)), button = !open || (!asked(on) && d?.choice) ? '' : fresh || asked(on) && (t || doubtful(on)) ? act('look', doubtful(on) ? 'Answer now' : 'Change', 'outline') : go('ship/change?on=' + on, 'Change', 'outline')
  return `${back}<div class="top">${eyebrow ? `<p class="eyebrow">${eyebrow}</p>` : ''}<h1 tabindex="-1">${e(title)}</h1>${doubtful(on) ? '<p class="line">May no longer fit. Work still follows it.</p>' : t === 'end' ? '<p class="line">No longer applies. You ended it today.</p>' : ''}</div>
    <dl class="facts">${doubtful(on) ? `<dt>What changed</dt><dd>${quiz[on].sign}</dd>` : ''}${was ? `<dt>Before</dt><dd>${e(was)}</dd>` : ''}${first ? `<dt>First answer</dt><dd>${e(d.text)}</dd>` : ''}<dt>${said[0]}</dt><dd>${said[0] === 'You wrote' ? quote(said[1]) : `<p>${e(said[1])}</p>`}</dd>${fresh || d.choice || t || whyOf(on) ? whyRow(on) : ''}<dt>Decided</dt><dd>${fresh || given ? `Quiz, ${voyage}, today` : `${d.how}, ${d.from}, ${d.at}`}</dd>${t ? `<dt>Asked again</dt><dd>${{ keep: 'Today, and you kept it. ', change: t === 'keep' ? 'Today, and you went back to it. ' : '', end: 'Today, and you ended it. ' }[did(on)]}${signOf(on)}</dd>` : ''}${d && !d.choice && t !== 'end' ? `<dt>Checked by</dt><dd>${heldBy(on) === 'program' ? 'A program' : 'The crew'}</dd>` : ''}</dl>
    ${['change', 'end'].includes(t) ? list('still', first ? 'Where the first answer was used' : ended(on) ? 'Where it was used' : 'Where the earlier answer was used', d.used.map(([name, how]) => [name, how === 'finished' ? 'Finished. It stays as it is' : othersStand()])) : ''}${list('follows', 'Followed by', ended(on) ? [] : [...(t === 'change' || fresh ? [] : d.used.map(([name, how]) => [name, how === 'going' && othersHeld() ? othersStand() : words[how]])), ...now])}
    ${button ? `${planNow() && planWarning(on) ? `<p class="then">If you change this, ${planWarning(on)}</p>` : ''}<p class="then">${button}</p>` : ''}`
}
const said2 = on => and(chose(on).map(o => o.title))
Object.assign(away, { others: waitlist })
Object.assign(times, Object.fromEntries(['fresh', 'try', 'paid', 'link', 'photo', 'write'].map(id => [id, { since: '1:12 PM' }])))
