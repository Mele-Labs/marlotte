// A Ship's decisions, for any Ship. Rules are limits on all work: whether each holds, and who checks it. Choices are one-off answers from a quiz. Planned; none of it exists today.

// `from` is where it was decided, `used` the Voyages that follow it and `said` the owner's own words, or the answer they chose.
// `held` says who checks it: a program, or crew who didn't do the work. `untested` means no finished work has used it. `value` is the part that can change on its own.
const rule = (text, held, from, at, more = {}) => ({ text, held, from, at, how: 'Sitting', used: [[voyage, 'approved']], ...more })
let decided = {
  length: rule('Reminders are at most 120 characters.', 'program', voyage, 'Mar 2', { value: '120', unit: 'characters', said: 'Short enough to read without opening it. 120 characters, tops.', caught: 'Twice. The crew fixed both.' }),
  quiet: rule(quiz.never.heard, 'program', voyage, 'Mar 2', { said: quiz.never.sample, used: [[voyage, 'approved'], [cited, 'proposed']] }),
  fields: rule('Keep only names and emails from a class list.', 'program', other, 'Mar 1', { said: 'Name and email', chose: true, used: [[other, 'approved']], caught: 'Once. The crew fixed it.' }),
  names: rule('Never show a student’s last name to other students.', 'crew', other, 'Mar 1', { said: 'Other students should never see a last name.', used: [[other, 'approved'], [voyage, 'approved']] }),
  price: rule('Show the price before anyone books.', 'crew', 'Cancel from a phone', 'Feb 26', { said: 'No surprises. Price first, then the button.', used: [], untested: true }),
}
// The rules each step is held to. A plan lists the ones its steps use and no others.
let ruleSteps = { send: ['length', 'quiet', 'names'], skip: ['quiet'], test: ['length', 'quiet', 'names'], tell: ['quiet'] }
// What the crew's work did and how they fix it within the rule, what they ask when keeping it costs part of the goal, and what a new program found.
let story = {
  broke: 'The reminder was 148 characters. The limit is 120.', ask: 'Allow longer reminders?', fix: 'Carpenter is shortening the class names.', why: 'Some classes are at another address. It doesn’t fit in 120 characters, even with short class names.', to: '160', only: 'Voyage', get cost() { return { lock: 'Phones cut off the end until the student opens it.', text: 'Each reminder may cost twice as much.' }[via()] || 'It takes longer to read.' }, kept: 'Reminders leave out the address, so some students may go to the wrong place.',
  found: 'Two finished screens show a last name to other students. The crew are fixing both.',
}

// The same screens for a Ship that isn't software. It keeps the first Ship's step ids, so every screen reads one shape.
const paper = (words, name, gap = words.length > 6 ? 38 : 52) => `<svg viewBox="0 0 260 340" role="img" aria-label="${name}" font-family="-apple-system, system-ui, sans-serif"><rect x="1" y="1" width="258" height="338" rx="8" fill="#fbfaf5" stroke="#b9c3c0"/>
  <text x="20" y="42" font-size="21" font-weight="700" fill="#24483c">Garden Club</text><text x="20" y="62" font-size="12" fill="#4d5b58">Spring issue</text><rect x="20" y="76" width="220" height="86" rx="4" fill="#a9c4a4"/><circle cx="76" cy="124" r="20" fill="#d98c4a"/><circle cx="128" cy="112" r="24" fill="#c8643c"/><circle cx="182" cy="126" r="18" fill="#e2b04f"/>
  ${words.map((w, i) => `<text x="${20 + (i % 2) * 114}" y="${188 + (i >> 1) * gap}" font-size="12" font-weight="600" fill="#16211f">${w}</text>${[0, 1, 2].map(n => `<rect x="${20 + (i % 2) * 114}" y="${196 + (i >> 1) * gap + n * 8}" width="${[102, 96, 70][n]}" height="3" fill="#b9c3c0"/>`).join('')}`).join('')}</svg>`
const email = (words, name) => phone(`<rect x="8" y="8" width="244" height="384" rx="24" fill="#fbfaf5"/><text x="26" y="58" font-size="21" font-weight="700" fill="#24483c">Spring issue</text><text x="26" y="78" font-size="12" fill="#4d5b58">From Garden Club</text>
  ${words.map((w, i) => `<text x="26" y="${108 + i * 35}" font-size="12" font-weight="600" fill="#16211f">${w}</text><rect x="26" y="${115 + i * 35}" width="206" height="3" fill="#b9c3c0"/><rect x="26" y="${122 + i * 35}" width="150" height="3" fill="#b9c3c0"/>`).join('')}`, name)
// The issue as the answers have it: who it is for, how it arrives and what is in it. The one question a rule raised can leave a story out.
const stories = ['Seeds to share', 'Plant swap', 'The new shed', 'Slugs, again', 'Who to ask']
const fewer = () => A.rule?.sent && A.rule.choice === 'keep'
const theIssue = noun => [`${noun} ${place('who')}`.trim(), place('how'), `with ${and([fewer() ? 'four stories' : 'all five stories', ...live('classes').map(o => o.saves)])}`].filter(Boolean).join(', ') + '.' + own('who', 'how', 'classes')
const drawIssue = (how, words) => (how === 'mail' ? email : paper)(words, `${how === 'mail' ? 'An email' : 'One page'} titled Spring issue, with ${and(words)}`)
const theDraft = (swapped, caption) => { const list = stories.filter(w => !fewer() || w !== 'Slugs, again'); if (swapped) list.unshift(...list.splice(1, 1)); return via() && { svg: drawIssue(via(), [...list, ...live('classes').map(o => cap(o.saves))]), caption } }
const issue = 'Send the spring issue', swap = 'Plan the plant swap'
const garden = {
  ship: 'Garden Club', voyage: issue, other: swap, goal: 'Get the spring issue to members on the first Monday in April.',
  mission: { title: 'Keep members in touch', line: 'Members know what’s on and who to ask.' },
  step: {
    setting: { id: 'setting', title: 'Gather the stories', outcome: 'Five stories, each agreed with the member who sent it.', who: 'navigator', needs: [] },
    send: { id: 'send', title: 'Write the issue', outcome: '', who: 'carpenter', needs: ['setting'] },
    skip: { id: 'skip', title: 'Choose the photos', outcome: 'One photo for each story.', who: 'bosun', needs: ['setting'] },
    test: { id: 'test', title: 'Read it through', outcome: 'Crew who didn’t write it read it as a member would, in time for the first Monday.', who: 'surveyor', needs: ['send', 'skip'] },
  },
  written: {
    setting: { accept: 'A good mix.', back: 'Ask Ana about the seed table.', fixed: 'Ana’s seed table is in, agreed with Ana.' },
    send: { accept: 'It reads well and it’s short.', back: 'Put the plant swap first.', fixed: 'The plant swap now comes first.' },
    skip: { accept: 'They suit the stories.', back: 'Use a shed photo with people in it.', fixed: 'The shed photo now has people in it.' },
    test: { accept: 'It’s ready to go.', back: 'Read it aloud once.', fixed: 'It was read aloud, and two long sentences are shorter.' },
  },
  checks: {
    setting: () => [check('Five stories are in.', ''), check('Each sender agreed to theirs.', '')],
    send: () => [check('Every date matches what the member sent.', ''), check(fewer() ? 'Four stories are in. One waits for summer.' : 'All five stories are in.', '')],
    skip: () => [check('Every story has one photo.', '')],
    test: () => [check('Every date is right.', ''), check('It can be read in five minutes.', '')],
  },
  fixedCheck: { setting: check('The seed story matches what Ana sent.', ''), send: check('The plant swap is the first story.', ''), skip: check('The new photo shows people at the shed.', ''), test: check('It reads well aloud.', '') },
  pictures: { send: (hour, fixed) => ({ now: [theDraft(fixed, 'The issue')], ...(fixed ? { before: [theDraft(false, 'What you sent back')] } : {}) }), test: () => ({ now: [theDraft(false, 'The issue')] }) },
  quiz: {
    who: { title: 'Who is this issue for?', changed: 'Who is this issue for, now that the plant swap brought new people?', why: 'This decides who the issue is written for.', sample: 'Anyone who came to the plant swap.', heard: { said: 'Everyone who came to the plant swap.', saves: 'The issue is for everyone who came to the plant swap.', place: 'for everyone who came to the plant swap' }, options: [
      { id: 'members', title: 'Every member', rec: true, text: 'They know the club already.', saves: 'The issue is for every member.', place: 'for every member' },
      { id: 'neighbours', title: 'Members and their neighbours', text: 'Some won’t know the club.', saves: 'The issue is for members and their neighbours.', place: 'for members and their neighbours' }] },
    how: { title: 'How should it arrive?', changed: 'How should it arrive, now that printing costs more?', why: 'This decides how it’s laid out.', options: [
      { id: 'paper', title: 'On paper', rec: true, text: 'Someone has to deliver it.', saves: 'The issue arrives on paper.', place: 'on paper', svg: drawIssue('paper', stories) },
      { id: 'mail', title: 'By email', text: 'Free. Not everyone reads email.', saves: 'The issue arrives by email.', place: 'by email', svg: drawIssue('mail', stories) }] },
    classes: { title: 'What goes in beside the stories?', changed: 'What goes in beside the stories, now that there are five of them?', why: 'This decides how much room the stories get.', several: true, whole: list => `Beside the stories, the issue has ${list}.`, sample: 'Something for children', options: [
      { id: 'dates', title: 'Spring dates', rec: true, saves: 'spring dates' }, { id: 'tips', title: 'Planting tips', rec: true, saves: 'planting tips' },
      { id: 'recipe', title: 'A recipe', saves: 'a recipe' }] },
  },
  changedFiles: ['Spring issue, draft 6'],
  decided: {
    length: rule('An issue is at most 900 words.', 'program', issue, 'Mar 2', { value: '900', unit: 'words', said: 'Nobody reads past one page. 900 words, tops.', used: [[issue, 'approved']], caught: 'Twice. The crew fixed both.' }),
    quiet: rule('Send on the first Monday of the month.', 'program', issue, 'Mar 2', { said: 'First Monday, so people know when to look.', used: [[issue, 'approved']], untested: true }),
    lock: rule('Every photo has its owner’s permission.', 'crew', issue, 'Mar 2', { said: 'Ask whoever took it. Every time.', used: [[issue, 'approved'], [swap, 'approved']] }),
    everyone: rule('Every story names who sent it.', 'crew', issue, 'Mar 2', { said: 'People like to see their name.', used: [[issue, 'approved']] }),
    names: rule('Use first names only.', 'crew', swap, 'Feb 20', { said: 'First names. Some members don’t want to be found.', used: [[swap, 'approved'], [issue, 'approved']] }),
    price: rule('No adverts inside a story.', 'crew', swap, 'Feb 20', { said: 'Sponsors get the back page, not the stories.', used: [], untested: true }),
  },
  ruleSteps: { setting: ['names'], send: ['length', 'everyone', 'names'], skip: ['lock'], test: ['length', 'names', 'quiet'] },
  story: {
    broke: 'The draft was 1,140 words. The limit is 900.', ask: 'Allow a longer issue?', fix: 'Carpenter is cutting the longest stories.', why: 'The five stories don’t fit in 900 words, even cut short.', to: '1,100', only: 'issue', get cost() { return via() === 'paper' ? 'It runs past one page.' : 'It takes longer to read.' }, kept: 'One of the five stories waits for summer.',
    found: 'Two finished issues name a member in full. The crew are fixing both.',
  },
  say: { start: 'The plant swap is on track.', ready: 'The plan for the spring issue is ready for you.', first: 'Gathering the stories is under way.', note: 'Four steps. The issue goes out on the first Monday.', words: 'Put the plant swap first.', last: 'It hasn’t gone out yet.', line: 'The spring issue goes out on the first Monday in April.', work: 'The stories are in. Writing the issue is under way.', update: 'Three stories are written. 2:05 PM', read: 'List what members will bring', plan: 'The spring issue goes out on the first Monday in April.',
    review: key => ({ setting: 'Five stories are in, each agreed with the member who sent it.', send: theIssue(A.rule?.sent && ['plan', 'always'].includes(A.rule.choice) ? 'One longer issue' : 'One short issue'), skip: 'Each story has one photo.', test: 'Surveyor read the whole issue as a member would.' })[key],
    get not() { return { paper: 'Not checked: how it looks printed.', mail: 'Not checked: how it looks on a phone.' }[via()] || '' } },
}
garden.plans = { 2: Object.values(garden.step) }
const studio = { ship, voyage, other, goal, mission, quiz, fixedCheck, step, written, checks, pictures, changedFiles, decided, ruleSteps, story, plans, say: {}, path }
garden.path = path
let say = studio.say
const board = (name, which) => ({ ship, voyage, other, goal, mission, quiz, fixedCheck, step, written, checks, pictures, changedFiles, decided, ruleSteps, story, plans, say, path } = which ? laterBoard(name, which) : name === 'garden' ? garden : studio)
const inGarden = () => S.ship === 'garden'
// One straight way through, with no turns drawn.
const straight = () => inGarden() || !!S.later
const drawnStates = () => S.later ? laterStates : gardenStates
// The second Ship draws one straight way through. The first draws the turns.
const gardenStates = { home: ['start', 'sent', 'question', 'resumed', 'plan', 'work', 'rule', 'step', 'stepnext', 'sentback', 'accepted', 'replan', 'newplan'], overview: ['none', 'question', 'plan', 'asked', 'approved', 'work', 'fixing', 'rule', 'step', 'stepnext', 'sentback', 'accepted', 'replan', 'newplan'], sitting: ['open', 'recording', 'recorded', 'nosave', 'offline'], review: ['open', 'recording', 'recorded', 'nosave', 'offline'], quiz: Object.keys(planning.statuses.quiz), page: Object.keys(planning.statuses.page), ship: Object.keys(planning.statuses.ship) }
const gardenResults = { setting: 'Step 1', send: 'Step 2', skip: 'Step 3', test: 'Step 4, the last', unchecked: 'A rule not checked', returned: 'After sending back', redo: 'Changed choice' }

const rules = () => S.crew === 'planned'
const ruleText = id => D[id]?.text || textNow(id)
const heldBy = id => D[id]?.held || decided[id].held
const holds = { program: 'A program checks this', crew: 'The crew check this' }
// Whoever did the work never checks it.
const checker = who => names[who === 'surveyor' ? 'bosun' : 'surveyor']
// The one drawn case where the crew's check of a rule didn't run before the work reached the owner.
const missed = () => rules() && S.on === 'unchecked' ? ['names'] : []
// It stays unchecked on the plan and in Decisions after the owner accepts that result. Sending it back clears it.
const gap = () => missed().length ? missed() : rules() && A.unchecked && !(A.unchecked.sent && A.unchecked.choice === 'back') ? ['names'] : []
const gapWords = () => `Not checked in “${step.send.title}”`
// Only the rules the plan's steps use, with any unchecked one last.
const planRules = (r, only) => [...new Set(plans[r].filter(p => !only || p.id === only).flatMap(p => ruleSteps[p.id] || []))].filter(id => !ended(id)).sort((a, b) => gap().includes(a) - gap().includes(b))
const ruleCount = r => asPlanned(r, () => { const n = rules() ? planRules(r).length : 0, out = gap().length, maybe = n ? planDoubts(r) : 0; return n ? `${count(n, 'rule')} ${n === 1 ? 'applies' : 'apply'}${out ? `, ${out} not checked` : ''}${maybe ? `, ${count(maybe, 'decision')} may no longer fit` : ''}` : '' })
const inPlan = id => id === 'length' && A.rule?.sent && A.rule.choice === 'plan' ? `${ruleText(id).replace(decided[id].value, story.to).slice(0, -1)}, as you allowed for this ${story.only}.` : ruleText(id)
const cites = r => asPlanned(r, () => {
  if (today()) return ''
  if (!rules()) return r !== 6 ? '' : `<section class="cites" aria-labelledby="cites"><h2 id="cites">Already decided</h2><ul class="rulings"><li><span>${e(ruleText('quiet'))}</span><small>${decided.quiet.from}, ${decided.quiet.at}</small></li></ul></section>`
  const list = planRules(r).filter(id => !lookedAt().includes(id)), state = id => since(id) ? e(since(id)) : doubtful(id) ? `May no longer fit. ${quiz[id].sign}` : gap().includes(id) ? 'Not checked' : id !== 'length' || S.screen !== 'overview' ? holds[heldBy(id)] : stage() === 'fixing' ? 'The crew are fixing this' : stage() === 'rule' && !A.rule?.sent ? 'Needs you' : holds[heldBy(id)]
  return earlierDecisions() + (!list.length ? '' : `<section class="cites" aria-labelledby="cites"><h2 id="cites">${planRules(r).length > list.length ? 'Other rules' : 'Rules'} for this plan ${chip(list.length)}</h2><ul class="rulings">${list.map(id => `<li>${go('ship/detail?on=' + id, e(inPlan(id)), 'link')}<small>${state(id)}</small></li>`).join('')}</ul></section>`)
})
// The rules one result was held to. Every one is checked, and broken work goes back, before the owner sees it. A check that didn't run is named, never shown as kept.
const resultRules = (id, who) => {
  const list = rules() ? planRules(S.plan, id) : [], kept = list.filter(x => !missed().includes(x))
  return (kept.length ? `<ul class="checked">${kept.map(x => `<li data-ok="true">${icon('done')}<span><span class="visually-hidden">Kept: </span>${e(inPlan(x))}</span><small>${heldBy(x) === 'program' ? 'Checked by a program' : `Checked by ${checker(who)}`}</small></li>`).join('')}</ul>` : '') + missed().map(x => `<p class="not">Not checked: ${e(ruleText(x))}</p>`).join('')
}
// Before the goal is planned there are no answers. After it, a screen opened straight from its address gets the recommended ones.
const early = () => /^(home\/(start|sent|notsent|question|resumed)|overview\/(none|question))\b/.test(S.homeTo) || /^overview\/(none|question)\b/.test(S.onNow)
const choices = () => { if (!Object.keys(Q).length && !early()) sampleAnswers(); return path.every(isAnswered) ? path.filter(decidedOn) : [] }
// Where this Voyage's own plan stands, seen from Decisions.
const followed = ([name, how]) => name !== voyage ? [name, how] : /^overview\/(none|question)\b/.test(S.onNow) ? '' : [name, waitingOn() ? (S.change.ready ? 'renewed' : 'coming') : /^overview\/(plan|asked)\b/.test(S.onNow) ? 'proposed' : how]
function decisionRows() {
  const find = (S.find || '').trim().toLowerCase(), has = text => !find || text.toLowerCase().includes(find)
  const known = id => has(ruleText(id) + (decided[id].q || '') + (decided[id].said || '') + decided[id].from)
  const all = Object.keys(decided).filter(id => !decided[id].choice && !ended(id) && !doubtful(id) && has(ruleText(id) + (decided[id].said || '') + decided[id].from)), picks = choices().filter(on => !asked(on) && has(becomes(on) + said(on) + quiz[on].title + voyage))
  const state = id => id === 'length' && S.status === 'needs' && !A.rule?.sent ? 'needs' : (id === 'length' && S.status === 'fixing') || D[id]?.leak ? 'broken' : gap().includes(id) ? 'unchecked' : decided[id].untested ? 'untested' : 'kept'
  const about = { needs: () => story.why, broken: id => D[id]?.leak ? story.found : `${story.broke} ${story.fix}`, unchecked: () => `“${step.send.title}”` }
  const row = id => `<li ${turn(id) ? 'data-stacked' : ''}>${go('ship/detail?on=' + id, e(ruleText(id)), 'link')}<small>${D[id]?.text ? 'Changed today · ' : todays(id) ? todays(id) + ' · ' : ''}${about[state(id)]?.(id) || holds[heldBy(id)]}</small>${D[id]?.since && state(id) === 'broken' ? `<small>${holds.program}, since ${D[id].since}</small>` : ''}${state(id) === 'needs' ? go('sitting/open?on=rule&plan=2', 'Answer', 'primary') : ''}</li>`
  const group = (id, glyph, title) => { const list = all.filter(x => state(x) === id); return list.length ? `<section aria-labelledby="${id}" data-group="${glyph}"><h3 id="${id}">${icon(glyph)}${title} ${chip(list.length)}</h3><ul class="rulings">${list.map(row).join('')}</ul></section>` : '' }
  const held = group('needs', 'diamond', 'Needs you') + group('broken', 'running', 'Broken, being fixed') + group('unchecked', 'pending', 'Not checked in a finished step') + group('kept', 'done', 'Kept') + group('untested', 'ring', 'Not used yet')
  return mayNotFit(known) + (held && `<section class="kind" aria-labelledby="rules"><h2 id="rules">Rules</h2>${held}</section>`) + (picks.length || pastChoices(known) ? `<section class="kind" aria-labelledby="choices"><h2 id="choices">Choices</h2><p class="hint">Later Voyages follow these.</p><ul class="rulings">${picks.map(on => `<li><small>${quiz[on].title}</small>${go('ship/detail?on=' + on, e(becomes(on)), 'link')}</li>`).join('')}${pastChoices(known)}</ul></section>` : '') + noLonger(known) || '<p class="nothing">Nothing matches.</p>'
}
// What any change to a rule does, said the same way everywhere.
const ruleReach = 'Applies to all work from now on. Finished work stays.'
planning.ship = () => {
  const s = S.status, on = S.on, d = decided[on]
  // First mate turns a fitting program on, within what the owner already lets the Ship run.
  if (['found', 'held'].includes(s) && rules()) D.names = { ...D.names, held: 'program', since: '9:10 AM', leak: true }
  const head = `<div class="top"><p class="eyebrow">${ship}</p><h1 tabindex="-1">Decisions</h1></div>`
  if (today()) return head + `<p class="unavailable">${ship} can’t keep decisions yet. Each Voyage lists its own.</p>`
  if (!rules()) return head + '<p class="unavailable">This Engine is too old to keep decisions. Plans and results work as before, but nothing checks them against what you decided.</p>'
  if (s === 'loading') return head + loading
  if (s === 'failed') return head + failed
  if (s === 'empty') return head + '<p class="nothing">No decisions yet. What you decide in a quiz or a Sitting is kept here.</p>'
  if (['open', 'offline', 'fixing', 'needs', 'unchecked', 'found'].includes(s)) return `${s === 'offline' ? '<p class="notice" role="status"><strong>Connection lost.</strong> You can read these, but not change them.</p>' : ''}${head}<input type="search" id="find" class="find" aria-label="Find a decision" placeholder="Find a decision" value="${e(S.find || '')}"><div id="found">${decisionRows()}</div>`
  const back = `<p class="up">${go('ship/open', 'All decisions', 'link')}</p>`
  const follows = list => list.length ? `<section aria-labelledby="follows"><h2 id="follows">Followed by</h2><ul class="effects">${list.map(([name, how]) => `<li><span>${name}</span><small>${{ approved: 'Plan approved', renewed: 'New plan waiting for you', coming: 'New plan on the way', finished: 'Finished', going: 'Under way' }[how] || 'Plan waiting for you'}</small></li>`).join('')}</ul></section>` : ''
  if (S.later && s === 'detail' && (path.includes(on) ? choices().includes(on) || decided[on] : decided[on].choice || asked(on))) return planning.laterDetail(on, back)
  if (path.includes(on)) return !choices().includes(on) ? back + '<p class="nothing">You haven’t decided this.</p>' : `${back}<div class="top"><p class="eyebrow">${quiz[on].title}</p><h1 tabindex="-1">${e(becomes(on))}</h1></div><dl class="facts"><dt>${chose(on).length ? 'You chose' : 'You wrote'}</dt><dd>${chose(on).length ? `<p>${e(said(on))}</p>` : quote(Q[on].words)}</dd>${whyRow(on)}<dt>Decided</dt><dd>Quiz, ${voyage}, Mar 2</dd></dl>${follows([[voyage, 'approved']].map(followed).filter(Boolean))}
    ${S.change?.approved ? '' : `${warning(on) ? `<p class="then">If you change this, ${warning(on)}</p>` : ''}<p class="then">${act('rechoose', 'Change', 'outline')}</p>`}`
  const value = D[on]?.value || d.value
  if (s === 'change' || s === 'nosave') return `${back}<div class="top"><p class="eyebrow">Change rule</p><h1 tabindex="-1">${e(ruleText(on))}</h1></div><form class="answer" aria-label="Change rule"><label for="ruling" class="words">${value ? 'New limit' : 'New rule'}</label>${value ? `<p class="limit"><input id="ruling" inputmode="numeric" value="${e(S.ruling ?? value)}"><span>${d.unit}</span></p>` : `<textarea id="ruling" rows="2">${e(S.ruling ?? ruleText(on))}</textarea>`}</form>
    <p class="then">${ruleReach}</p>
    <div class="foot">${s === 'nosave' ? '<p class="refused" id="said" tabindex="-1" role="alert"><strong>Not saved.</strong> Your change is still here. Try again.</p>' : ''}${act('decide', 'Save' + key('⌘↵'), 'primary')}${go('ship/detail?on=' + on, 'Cancel', 'quiet')}<span class="hint" id="missing" role="status"></span></div>`
  if (s === 'changed' && !D[on]?.text) D[on] = { ...D[on], text: on === 'quiet' && !inGarden() ? 'No messages before 9 AM or after 8 PM.' : d.value ? d.text.replace(d.value, story.to) : d.text, value: d.value && story.to, was: d.text }
  const was = D[on]?.was, held = heldBy(on)
  const how = `<p>${held !== 'program' ? 'The crew' : D[on]?.since ? `A program, since ${D[on].since}. Lookout found it and First mate turned it on.` : 'A program'}</p>${d.untested ? '<p>Not used yet by any finished work.</p>' : ''}`
  return `${back}<div class="top"><h1 tabindex="-1">${e(ruleText(on))}</h1>${gap().includes(on) && !D[on]?.leak ? `<p class="line">${gapWords()}.</p>` : ''}</div>${s === 'changed' ? `<p class="saved-now" role="status">${icon('done')}<span>Changed at 10:12 AM. ${ruleReach}</span></p>` : ''}
    <dl class="facts">${D[on]?.leak ? `<dt>Broken</dt><dd>${story.found}</dd>` : ''}${d.said && !was ? `<dt>${d.chose ? 'You chose' : 'You wrote'}</dt><dd>${d.chose ? `<p>${e(d.said)}</p>` : quote(d.said)}</dd>` : ''}<dt>Decided</dt><dd>${d.how}, ${d.from}, ${d.at}</dd>${was ? `<dt>Before</dt><dd>${e(was)}</dd>` : ''}<dt>Checked by</dt><dd>${how}</dd>${d.caught ? `<dt>Stopped work</dt><dd>${d.caught}</dd>` : ''}</dl>
    ${follows(d.used.map(followed).filter(Boolean))}
    <p class="then">${go('ship/change?on=' + on, 'Change', 'outline')}</p>`
}
planning.act.decide = () => {
  const d = decided[S.on], now = D[S.on]?.value || d.value, was = ruleText(S.on), text = (S.ruling ?? (now || was)).trim()
  const wrong = !text ? (now ? 'Write a limit.' : 'Write the rule.') : text === (now || was) ? 'Nothing has changed.' : now && !/^[1-9][\d,]*$/.test(text) ? 'Write a number.' : ''
  if (wrong) { $('#missing').textContent = wrong; return $('#ruling').focus() }
  D[S.on] = { ...D[S.on], text: now ? was.replace(now, text) : text, value: now && text, was }; S.ruling = undefined
  move('ship/changed?on=' + S.on)
}

// The one case that needs the owner: keeping the rule would cost part of the goal. Otherwise the crew keep it and carry on. The narrowest exception is recommended.
const limit = n => `${n} ${decided.length.unit}`
const ruleAsk = () => ({ title: story.ask, since: '2:22 PM', voyage, rule: true, options: [
  { id: 'plan', title: `Allow ${limit(story.to)}, this ${story.only} only`, rec: true, text: `${story.cost} The rule stays ${limit(decided.length.value)}.` },
  { id: 'always', title: `Change the rule to ${limit(story.to)}`, text: ruleReach },
  { id: 'keep', title: `Keep ${limit(decided.length.value)}`, text: story.kept }], done: () => 'Recorded at 2:31 PM. First mate has your answer.' })
const ruleLead = () => story.why + (settled.includes(S.status) ? '' : ` “${step.send.title}” is on hold until you answer. The rest carries on.`)
