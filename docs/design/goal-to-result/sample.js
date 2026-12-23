// Made-up content. No name, time, message, picture or result here comes from a real record.
let ship = 'Studio Bookings'
let goal = 'Students keep forgetting their class. Send them a reminder the evening before.'
let voyage = 'Remind students before class'

let other = 'Import a class list'
let mission = { title: 'Make booking a class easy', line: 'Students book, pay and turn up without calling the front desk.' }

// `needs` names the steps that must be accepted first, as the Engine's plan does.
let step = {
  setting: { id: 'setting', title: 'Add a reminder setting', outcome: '', who: 'carpenter', needs: [] },
  send: { id: 'send', title: 'Send the reminder', outcome: 'It arrives at 6 PM the evening before class.', who: 'carpenter', needs: ['setting'] },
  skip: { id: 'skip', title: 'Skip cancelled classes', outcome: 'Nobody is reminded about a class that isn’t happening.', who: 'carpenter', needs: ['setting'] },
  test: { id: 'test', title: 'Test and review it', outcome: 'Crew who didn’t build it use it as a student would.', who: 'surveyor', needs: ['send', 'skip'] },
}
const more = [['hour', 'Let students pick the hour', 'setting'], ['room', 'Name the room', 'send'], ['remind', 'Remind the teacher', 'send'], ['spanish', 'Write it in Spanish', 'send'], ['help', 'Add a help page', 'send']]
  .map(([id, title, need]) => ({ id, title, outcome: '', who: 'carpenter', needs: [need] }))
let plans = {
  1: [step.setting, { ...step.send, outcome: 'It arrives at 8 PM the evening before class.' }, { ...step.test, needs: ['send'] }],
  2: [step.setting, { ...step.send, mark: 'Changed', was: 'It arrives at 8 PM the evening before class.' }, { ...step.skip, mark: 'New' }, step.test],
  3: [step.setting, step.send, step.skip, ...more, { ...step.test, needs: ['send', 'skip', ...more.map(p => p.id)] }],
}
const hours = { 1: 8, 2: 6, 3: 6 }

// When each step started, finished and was answered, then the same once it came back.
const times = {
  setting: { since: '9:52 AM', done: '11:40 AM', answered: '11:52 AM', again: '12:40 PM', reanswered: '12:48 PM' },
  send: { since: '1:12 PM', done: '3:05 PM', answered: '3:12 PM', again: '3:50 PM', reanswered: '3:58 PM' },
  skip: { since: '1:12 PM', done: '4:05 PM', answered: '4:11 PM', again: '4:40 PM', reanswered: '4:46 PM' },
  test: { since: '4:50 PM', done: '5:45 PM', answered: '5:52 PM', again: '6:20 PM', reanswered: '6:28 PM' },
}
// What the owner might write: a reason to accept, what to change, and what came back.
let written = {
  setting: { accept: 'Students can turn it off.', back: 'Say when it arrives.', fixed: 'The setting now says when the reminder arrives.' },
  send: { accept: 'It arrives when students need it.', back: 'Say which room it’s in.', fixed: 'The reminder now names the room.' },
  skip: { accept: 'Nobody turns up to a cancelled class.', back: 'Students should see that it’s cancelled.', fixed: 'The class page now says it’s cancelled.' },
  failing: { accept: 'We rarely cancel. Fix it next.', back: 'Don’t send one when the class is cancelled.', fixed: 'A cancelled class no longer sends a reminder.' },
  test: { accept: 'It works the way a student would use it.', back: 'Try it on an Android phone.', fixed: 'It was tried on an Android phone too.' },
  whole: { accept: 'It works the way a student would use it.', back: 'Say which room it’s in.' },
}

// `independent` is the record's own word: the others say "Checked by its builder".
const check = (text, command, by = 'surveyor', ok = true) => ({ ok, text, by, independent: by === 'surveyor', command })
const small = check('The words fit on a small phone.', 'npm run test:layout -- --width 320', 'carpenter')
const failing = check('A cancelled class still sent a reminder.', 'npm test -- cancelled-class', 'surveyor', false)
let checks = {
  setting: () => [check(live('who')[0]?.id === 'asked' ? 'Reminders stayed off until a student turned them on.' : 'Turning reminders off was saved.', 'npm test -- reminder-setting'), small],
  send: hour => [check(`The reminder arrived at ${hour} PM the evening before.`, 'npm test -- reminder-time'), small],
  skip: () => [check('A cancelled class sent nothing.', 'npm test -- cancelled-class'), check('Other classes still got theirs.', 'npm test -- reminder-time')],
  failing: () => [failing, check('Other classes still got theirs.', 'npm test -- reminder-time')],
  test: hour => [...checks.send(hour).slice(0, 1), check('Turning reminders off stopped them.', 'npm test -- reminder-setting'), checks.skip()[0]],
}
checks.whole = hour => [...checks.test(hour), small]
let fixedCheck = {
  setting: check('The setting shows the time.', 'npm test -- reminder-setting-time'),
  send: check('The reminder names the room.', 'npm test -- reminder-room'),
  skip: check('The class page says it’s cancelled.', 'npm test -- class-page'),
  test: check('The reminder arrived on an Android phone.', 'npm test -- reminder-android'),
}
// What a result allows, its main risk and how to undo it. No record holds these today.
const allows = [
  ['What it allows', 'Sending reminders to the test class.'],
  ['Main risk', 'A student who booked twice could get two reminders.'],
  ['Undo', 'Turn reminders off. The ones already sent can’t be taken back.'],
]
let changedFiles = ['src/settings/reminders.ts', 'src/reminders/send.ts']

// The sample product's own screens, drawn here so no real product appears.
let drawn = 0
function phone(body, name) {
  const glass = `glass-${++drawn}`
  return `<svg viewBox="0 0 260 400" role="img" aria-label="${name}" font-family="-apple-system, system-ui, sans-serif">
  <rect x="1" y="1" width="258" height="398" rx="30" fill="#20303a"/><clipPath id="${glass}"><rect x="8" y="8" width="244" height="384" rx="24"/></clipPath><g clip-path="url(#${glass})">${body}</g></svg>`
}
const lock = (hour, note, name) => phone(`<rect x="8" y="8" width="244" height="384" rx="24" fill="#3c6470"/>
  <circle cx="206" cy="318" r="112" fill="#4d7a80"/><circle cx="52" cy="372" r="92" fill="#325660"/>
  <text x="130" y="66" text-anchor="middle" font-size="14" fill="#e8f1f0">Tuesday, March 3</text>
  <text x="130" y="122" text-anchor="middle" font-size="56" font-weight="600" fill="#fff">${hour}:00</text>${note}`, name)
const note = room => `<rect x="20" y="152" width="220" height="${room ? 104 : 86}" rx="16" fill="#f6f8f7"/>
  <rect x="32" y="166" width="22" height="22" rx="6" fill="#c8643c"/><path d="M38 177.500l4 4 7-8" fill="none" stroke="#fff" stroke-width="2.200"/>
  <text x="62" y="181" font-size="12" font-weight="600" fill="#30423f">Studio Bookings</text><text x="228" y="181" text-anchor="end" font-size="11" fill="#5c6b68">now</text>
  <text x="32" y="207" font-size="14" font-weight="600" fill="#16211f">Pottery is tomorrow</text>
  <text x="32" y="226" font-size="13" fill="#30423f">10 AM with Rosa</text>${room ? '<text x="32" y="244" font-size="13" fill="#30423f">Room 2</text>' : ''}`
const rowSvg = (y, label, on) => `<rect x="24" y="${y}" width="212" height="50" rx="12" fill="#fff"/><text x="38" y="${y + 30}" font-size="13" fill="#16211f">${label}</text>
  ${on === undefined ? `<text x="222" y="${y + 30}" text-anchor="end" font-size="13" fill="#5c6b68">English</text>` : `<rect x="186" y="${y + 13}" width="38" height="24" rx="12" fill="${on ? '#2f7d62' : '#b9c3c0'}"/><circle cx="${on ? 212 : 198}" cy="${y + 25}" r="10" fill="#fff"/>`}`
const settings = (rows, name) => phone(`<rect x="8" y="8" width="244" height="384" rx="24" fill="#eef1ee"/>
  <text x="26" y="66" font-size="24" font-weight="700" fill="#16211f">Settings</text>${rows}`, name)

// A reminder the way the owner chose it. In their own words there is nothing to draw, so there is no picture.
const night = (hour, shows, room, caption) => { const how = via(); return how && { svg: how === 'text' ? texts(shows, room) : how === 'mail' ? inbox(shows, room) : lock(hour, shows ? note(room) : '', shows ? `A phone at ${hour} PM showing: Pottery is tomorrow, 10 AM with Rosa${room ? ', Room 2' : ''}` : `A phone at ${hour} PM with no reminder`), caption } }
const reminders = (hour, on, timed, caption) => ({ svg: settings(on === undefined ? rowSvg(92, 'News and offers', false) + rowSvg(152, 'Language')
  : rowSvg(92, 'Class reminders', on) + (timed ? `<text x="38" y="162" font-size="12" fill="#4d5b58">${hour} PM the evening before</text>` : '') + rowSvg(180, 'News and offers', false) + rowSvg(240, 'Language'),
on === undefined ? 'Settings with no reminder setting' : `Settings with Class reminders turned ${on ? 'on' : 'off'}`), caption })
const classPage = caption => ({ svg: phone(`<rect x="8" y="8" width="244" height="384" rx="24" fill="#eef1ee"/><text x="26" y="66" font-size="24" font-weight="700" fill="#16211f">Your classes</text>
  <rect x="24" y="92" width="212" height="86" rx="12" fill="#fff"/><text x="38" y="120" font-size="14" font-weight="600" fill="#16211f">Pottery</text><text x="38" y="140" font-size="13" fill="#30423f">Wednesday, 10 AM</text><text x="38" y="162" font-size="13" font-weight="600" fill="#a13d2d">Cancelled</text>`, 'Your classes: Pottery, Wednesday, 10 AM, Cancelled'), caption })
// Each step's own pictures. `fixed` is what came back after Send back, and its "before" is what was sent back.
let pictures = {
  setting: (hour, fixed) => ({ now: [reminders(hour, live('who')[0]?.id !== 'asked', fixed, 'The new setting')], before: [fixed ? reminders(hour, live('who')[0]?.id !== 'asked', false, 'What you sent back') : reminders(hour, undefined, false, 'No setting')] }),
  send: (hour, fixed) => ({ now: [night(hour, true, fixed, 'The evening before class')], before: [fixed ? night(hour, true, false, 'What you sent back') : night(hour, false, false, 'No reminder')] }),
  skip: (hour, fixed) => ({ now: [...(fixed ? [classPage('The class page')] : []), night(hour, false, false, 'A cancelled class')], before: [fixed ? night(hour, false, false, 'What you sent back') : night(hour, true, false, 'A cancelled class')] }),
  failing: (hour, fixed) => ({ now: [night(hour, !fixed, false, 'A cancelled class')], before: [night(hour, true, false, fixed ? 'What you sent back' : 'A cancelled class')] }),
  test: hour => ({ now: [night(hour, true, false, 'With reminders on'), night(hour, false, false, 'With reminders off')] }),
}
pictures.whole = hour => ({ now: [pictures.send(hour).now[0], pictures.setting(hour).now[0]], before: [pictures.send(hour).before[0], pictures.setting(hour).before[0]] })

// Three later goals. The first was clear enough to plan at once, the second follows what was already decided.
const clear = 'Explain how to cancel', cited = 'Tell teachers a class is full'
step.mark = { id: 'mark', title: 'Record a cancelled class', outcome: 'The calendar says which classes are cancelled.', who: 'carpenter', needs: ['setting'] }
const brief = (id, title, outcome, who, needs = []) => ({ id, title, outcome, who, needs })
plans[4] = [{ ...step.setting, held: 'Accepted by you' }, { ...step.send, held: 'Carries on' }, { ...step.mark, mark: 'New' }, { ...step.skip, needs: ['mark'], held: 'On hold until “Record a cancelled class” is accepted' }, step.test]
plans[5] = [brief('write', 'Write the help page', 'It says how to cancel, and by when.', 'carpenter'), brief('link', 'Link it from each class', 'Students find it where they look.', 'carpenter', ['write']), brief('test', 'Test and review it', 'Crew who didn’t build it cancel a class with it.', 'surveyor', ['link'])]
plans[6] = [brief('tell', 'Tell the teacher', 'A message arrives when the last place is booked.', 'carpenter'), brief('test', 'Test and review it', 'Crew who didn’t build it fill a class and wait for the message.', 'surveyor', ['tell'])]
plans[7] = [step.setting, step.send, { ...step.test, needs: ['send'] }]
Object.assign(hours, { 4: 6, 7: 6 })
times.mark = { since: '2:33 PM', done: '3:20 PM', answered: '3:24 PM', again: '3:50 PM', reanswered: '3:58 PM' }
// What First mate filled in for itself. Skipped quiz questions join these.
const guessedHours = 'Between 8 AM and 9 PM, even when someone books late.'
const assumed = {
  1: ['8 PM, the evening before class.', guessedHours],
  2: [guessedHours],
  5: ['Students can cancel until the day before.', 'The page is in English only.', 'It opens from the class, not from Settings.'],
}

const mail = (shows, room) => `<rect x="8" y="8" width="244" height="384" rx="24" fill="#eef1ee"/><text x="26" y="66" font-size="24" font-weight="700" fill="#16211f">Inbox</text>
  ${[...(shows ? [['Studio Bookings', `Pottery is tomorrow${room ? ', Room 2' : ''}`, 700]] : []), ['Garden Club', 'Spring planting list', 400], ['City Library', 'Your loan ends soon', 400]].map(([from, line, w], i) => [from, line, 92 + i * 72, w]).map(([from, line, y, w]) => `<rect x="24" y="${y}" width="212" height="62" rx="12" fill="#fff"/><text x="38" y="${y + 26}" font-size="13" font-weight="${w}" fill="#16211f">${from}</text><text x="38" y="${y + 46}" font-size="13" fill="#30423f">${line}</text>`).join('')}`
const texted = (shows, room) => `<rect x="8" y="8" width="244" height="384" rx="24" fill="#fff"/><text x="130" y="60" text-anchor="middle" font-size="14" font-weight="600" fill="#16211f">Studio Bookings</text><line x1="8" x2="252" y1="78" y2="78" stroke="#d5dcda"/>
  ${!shows ? '<text x="130" y="126" text-anchor="middle" font-size="13" fill="#5c6b68">No messages</text>' : `<rect x="24" y="100" width="190" height="84" rx="16" fill="#e6ebe9"/><text x="38" y="126" font-size="14" fill="#16211f">Pottery is tomorrow,</text><text x="38" y="146" font-size="14" fill="#16211f">10 AM with Rosa${room ? ', Room 2' : ''}.</text><text x="38" y="168" font-size="13" fill="#30423f">Reply STOP to end these.</text>`}`
const texts = (shows, room) => phone(texted(shows, room), shows ? `A text message saying: Pottery is tomorrow, 10 AM with Rosa${room ? ', Room 2' : ''}. Reply STOP to end these.` : 'Text messages with no reminder')
const inbox = (shows, room) => phone(mail(shows, room), shows ? `An inbox with Pottery is tomorrow${room ? ', Room 2' : ''} at the top` : 'An inbox with no reminder')
const listing = (body, name) => phone(`<rect x="8" y="8" width="244" height="384" rx="24" fill="#eef1ee"/><text x="26" y="66" font-size="24" font-weight="700" fill="#16211f">Your classes</text>${body}<rect x="24" y="190" width="212" height="72" rx="12" fill="#fff"/><text x="38" y="220" font-size="14" font-weight="600" fill="#16211f">Drawing</text><text x="38" y="242" font-size="13" fill="#30423f">Friday, 6 PM</text>`, name)
const pottery = (extra, shade = '#16211f') => `<rect x="24" y="92" width="212" height="86" rx="12" fill="#fff"/><text x="38" y="120" font-size="14" font-weight="600" fill="${shade}">Pottery</text><text x="38" y="140" font-size="13" fill="${shade}">Wednesday, 10 AM</text>${extra}`

// `saves` is the decision an answer becomes, and `place` the same words inside a plan's step and its result. `why` says what the answer changes in the plan.
let quiz = {
  who: { title: 'Who should get a reminder?', changed: 'Who should get a reminder, now that classes have waiting lists?', why: 'This decides whether reminders start on or off.', sample: 'Only people who missed a class before.', heard: { said: 'Only students who have missed a class.', saves: 'Only students who have missed a class get reminders.', adds: 'Changes step 1: reminders start after a missed class.' }, options: [
    { id: 'everyone', title: 'Everyone with a class', rec: true, text: 'Students can turn it off.', saves: 'Everyone with a class gets reminders.' },
    { id: 'asked', title: 'Only students who ask', text: 'Off until a student turns it on.', saves: 'Only students who ask get reminders.' }] },
  how: { title: 'How should it arrive?', changed: 'How should it arrive, now that some students don’t have the app?', why: 'This decides the cost and who can get one.', options: [
    { id: 'lock', title: 'On the lock screen', rec: true, text: 'Free. Students need the app.', saves: 'Reminders arrive on the lock screen.', place: 'on the lock screen', svg: lock(6, note(), 'A lock screen at 6 PM showing: Pottery is tomorrow, 10 AM with Rosa') },
    { id: 'text', title: 'As a text message', text: 'About 4¢ each. Needs a phone number.', saves: 'Reminders arrive as text messages.', place: 'as a text message', svg: texts(true) },
    { id: 'mail', title: 'By email', text: 'Free. Easy to miss.', saves: 'Reminders arrive by email.', place: 'by email', svg: inbox(true) }] },
  classes: { title: 'Which classes should send one?', changed: 'Which classes should send one, now that workshops have their own calendar?', why: 'This decides which classes step 2 covers.', several: true, whole: list => cap(list) + ' send reminders.', sample: 'Not the free trial ones', options: [
    { id: 'dropin', title: 'Drop-in classes', rec: true, saves: 'drop-in classes' }, { id: 'course', title: 'Courses', rec: true, saves: 'courses' },
    { id: 'private', title: 'Private lessons', saves: 'private lessons' }, { id: 'online', title: 'Online classes', saves: 'online classes' }] },
}
const path = Object.keys(quiz)
// Not a quiz question, because it doesn't change the plan. First mate assumed it, then the owner settled it for the Ship in a Sitting.
quiz.never = { sample: 'Wake anyone up. Nothing late, nothing first thing.', heard: 'No messages before 8 AM or after 9 PM.' }
// The same card with two pictures, and with four where one has none.
quiz.two = { title: 'Where should students turn it off?', why: 'This decides which screen changes.', options: [
  { id: 'settings', title: 'In Settings', rec: true, text: 'With their other choices.', svg: settings(rowSvg(92, 'Class reminders', true) + rowSvg(152, 'News and offers', false), 'Settings with a Class reminders switch') },
  { id: 'class', title: 'On each class', text: 'One class at a time.', svg: listing(pottery('<text x="38" y="164" font-size="13" font-weight="600" fill="#2b6455">Turn off reminder</text>'), 'A class with Turn off reminder under it') }] }
quiz.four = { title: 'How should a cancelled class look?', why: 'Students see this in Your classes.', options: [
  { id: 'say', title: 'Say it’s cancelled', rec: true, text: 'Nobody has to guess.', svg: listing(pottery('<text x="38" y="164" font-size="13" font-weight="600" fill="#a13d2d">Cancelled</text>'), 'Your classes: Pottery marked Cancelled') },
  { id: 'cross', title: 'Cross it out', text: 'Hard to hear in a screen reader.', svg: listing(pottery('<path d="M38 115.500h52M38 135.500h108" stroke="#16211f" stroke-width="1.500"/>'), 'Your classes: Pottery crossed out') },
  { id: 'grey', title: 'Grey it out', text: 'Easy to miss.', svg: listing(pottery('', '#8a9693'), 'Your classes: Pottery in grey') },
  { id: 'hide', title: 'Leave it out', text: 'Students may think they never booked.' }] }
