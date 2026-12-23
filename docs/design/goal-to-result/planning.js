// Before the crew starts: First mate's quiz, the plan's Page and what the Ship has decided. All of it is planned; none of it exists today.

Object.assign(window, { Q: {}, D: {} })
const planning = {
  statuses: {
    quiz: { open: 'Open', reading: 'Reading your words', confirm: 'How First mate understood it', changed: 'Changed after you answered', nosave: 'Couldn’t save', offline: 'Offline', done: 'Finished', none: 'Nothing to ask', loading: 'Loading', failed: 'Couldn’t load' },
    page: { open: 'Before approval', approved: 'After approval', edited: 'Edited after approval', asked: 'Asked for a new plan', nosave: 'Couldn’t save', offline: 'Offline', loading: 'Loading', failed: 'Couldn’t load' },
    ship: { open: 'All kept', fixing: 'One being fixed', needs: 'One needs you', unchecked: 'One not checked in a finished step', detail: 'One rule', change: 'Changing it', changed: 'Changed', found: 'A program started', held: 'One rule, program started', nosave: 'Couldn’t save', empty: 'None yet', offline: 'Offline', loading: 'Loading', failed: 'Couldn’t load' },
  },
  titles: { quiz: 'Quiz', page: 'Page', ship: 'Decisions' },
  subjects: {
    quiz: { who: '1, choose one', how: '2, pictures', classes: '3, pick several', two: 'Two pictures', four: 'Four, one without a picture' },
    ship: { length: 'A limit', quiet: 'Checked by a program', names: 'Checked by the crew', price: 'Not used yet', who: 'Choice 1', how: 'Choice 2', classes: 'Choice 3' },
  },
  act: {},
}
const away = { columns: other, clear, cited }
const answerOf = on => Q[on] ||= { picks: [], words: '' }
const isAnswered = on => !!Q[on]?.sent
const left = () => path.filter(on => !isAnswered(on))
const and = list => list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list.at(-1)
const cap = s => s.replace(/^./, c => c.toUpperCase())
// An answer in the reader's words, then the decision it becomes.
const sentence = s => cap(s.trim()).replace(/([^.!?])$/, '$1.')
// Today the one question before planning is answered in a Sitting.
const reply = on => today() && on === 'who' ? { picks: [A.who?.choice], words: A.who?.words || '', sent: A.who?.sent } : Q[on]
const chose = on => quiz[on].options.filter(o => reply(on)?.picks.includes(o.id))
const heard = on => reply(on).words.trim() === quiz[on].sample && quiz[on].heard
// Words added to a pick-several answer stand beside the picks. On a choose-one question they are the answer.
const said = on => { if (asked(on)) return Q[on].skipped ? 'Skipped' : turn(on) === 'change' ? `Changed. ${newText(on)}` : outcomeOf(on) || ''; const a = Q[on], names = and(chose(on).map((o, i) => i ? o.title.toLowerCase() : o.title)); return a.skipped ? 'Skipped' : !a.words.trim() ? names : names ? `${names}. ${sentence(a.words)}` : heard(on)?.said || sentence(a.words) }
const becomes = on => { if (asked(on)) return `${outcomeOf(on)}: ${textNow(on)}`; const picks = chose(on), words = reply(on).words.trim(); return !picks.length ? heard(on)?.saves || sentence(words) : (quiz[on].several ? quiz[on].whole(and(picks.map(o => o.saves))) : picks[0].saves) + (words ? ' ' + sentence(words) : '') }
// First mate goes with its own pick for a skipped question, and the plan says so.
const picked = on => { if (asked(on)) return decided[on].text; const q = quiz[on], rec = q.options.filter(o => o.rec); return q.several ? q.whole(and(rec.map(o => o.saves))) : rec[0]?.saves }
const skipped = () => path.filter(on => Q[on]?.skipped && !asked(on)).map(picked).filter(Boolean)
// What a rule already holds is not an assumption, so a plan with rules doesn't say its quiet hours twice.
const assumptions = r => [...(straight() ? [] : assumed[r] || []).filter(t => !rules() || t !== guessedHours), ...([1, 2].includes(r) || S.later ? [...skipped(), ...endedGuess()] : [])]
// Every answer is read from here, so the plan, the decision and the result say the same words.
const decidedOn = on => !!reply(on)?.sent && !reply(on).skipped
const live = on => decidedOn(on) ? chose(on) : quiz[on].options.filter(o => o.rec)
const via = () => live('how')[0]?.id
const now = on => decidedOn(on) ? becomes(on) : picked(on)
const place = on => live(on)[0]?.place || (decidedOn(on) && heard(on)?.place) || ''
// The owner's own words are carried as they are, after the sentence they belong to.
const own = (...list) => list.filter(on => decidedOn(on) && reply(on).words.trim() && !(!chose(on).length && heard(on))).map(on => ' ' + sentence(reply(on).words)).join('')
const arrives = when => { const kinds = live('classes'); return `arrives ${place('how')} ${when}${kinds.length ? `, for ${and(kinds.map(o => o.saves))}` : ''}.`.replace('  ', ' ') + own('how', 'classes') }
// The steps an answer changes say so.
const carries = {
  studio: { setting: () => now('who') + ({ everyone: ' They can turn them off.', asked: ' They turn them on in Settings.' }[live('who')[0]?.id] || ''), send: p => p.outcome.replace(/^It arrives (at .*)\.$/, (all, when) => 'It ' + arrives(when)) },
  garden: { send: () => theIssue('One short issue') },
}
const carried = p => (!S.later && carries[S.ship][p.id]?.(p)) || p.outcome
const promise = p => keptWords(p)

function sampleAnswers(upTo) {
  for (const on of path) { if (on === upTo) break; Q[on] ||= { picks: quiz[on].options.filter(o => o.rec).map(o => o.id), words: '', sent: true, ...(asked(on) && { pick: quiz[on].to.options?.[0].id }) } }
}
planning.read = q => {
  const on = q.get('on'), s = S.status
  const r = +q.get('plan'); S.plan = S.change && r === S.change.next ? r : straight() ? 2 : [1, 2, 3, 4, 7].includes(r) && !(r === 3 && ['open', 'offline'].includes(s)) ? r : 2; S.from = ''
  S.on = (S.screen === 'ship' ? !['found', 'held'].includes(s) && { ...decided, ...quiz } : S.later ? quiz : planning.subjects[S.screen])?.[on] && (S.screen !== 'quiz' || quiz[on]) && (S.screen !== 'ship' || decided[on] || path.includes(on)) ? on : S.screen === 'quiz' ? path[0] : S.screen !== 'ship' ? '' : ['found', 'held'].includes(s) ? 'names' : 'length'
  if (s === 'changed' && S.screen === 'quiz' && !path.includes(S.on)) S.on = 'who'
  // A choice is changed by answering its question again, so it has no form of its own.
  if (S.screen === 'ship' && path.includes(S.on) && ['change', 'nosave', 'changed'].includes(s)) S.status = 'detail'
  if (S.screen === 'ship' && s === 'unchecked') A.unchecked ||= { choice: 'accept', words: '', sent: true }
  if (S.screen !== 'quiz') return
  if (path.includes(S.on) || s === 'done') sampleAnswers(['done', 'changed'].includes(s) ? '' : S.on)
  if (asked(S.on) && Q[S.on]?.sent && s === 'open' && !S.editing) S.editing = { was: copy(Q), now: S.onNow, home: S.homeTo, on: S.on, quiz: true }
  const a = answerOf(S.on)
  if (['reading', 'confirm'].includes(s) && !a.words.trim()) { a.words = quiz[S.on].sample || 'Ask the teacher first.'; a.picks = quiz[S.on].several ? [quiz[S.on].options[1].id] : [] }
  if (s === 'changed' && !a.was && a.sent) { a.was = said(S.on) === 'Skipped' ? '' : said(S.on); a.picks = []; a.words = ''; a.sent = false }
  if (s === 'nosave' && !a.picks.length && !a.words) a.picks = [quiz[S.on].options[0].id]
}

// The quiz: one question at a time, with what was said so far above it

function heardSoFar(rows, change = true) {
  return `<ul class="heard">${rows.map(on => `<li><span>${quiz[on].title}</span><strong>${e(said(on))}</strong>${change ? go('quiz/open?on=' + on, 'Change', 'link', `aria-label="Change: ${quiz[on].title}"`) : ''}</li>`).join('')}</ul>`
}
planning.quiz = () => {
  const s = S.status, on = S.on, q = quiz[on], a = answerOf(on), extra = !path.includes(on)
  const bare = `<div class="top"><p class="eyebrow">Quiz</p><h1 tabindex="-1">${voyage}</h1></div>`
  if (today()) return bare + `<p class="unavailable">First mate can’t quiz you in Marlotte yet. A question it asks appears in the Sitting.</p><p class="then">${go('overview/question', 'Open Voyage', 'outline')}</p>`
  if (s === 'loading') return bare + loading
  if (s === 'failed') return bare + failed
  if (s === 'none') return bare + `<p class="nothing">First mate has no questions.</p><p class="then">${go('overview/none', 'Open Voyage', 'outline')}</p>`
  if (s === 'done') return finishedQuiz()
  const at = path.indexOf(on) + 1, earlier = extra || (S.editing && !S.editing.quiz) ? [] : path.slice(0, at - 1).filter(isAnswered)
  const top = (title, line) => `${s === 'offline' ? `<p class="notice" role="status"><strong>Connection lost.</strong> Your answers stay on this Mac and are sent when you’re back.</p>` : ''}${earlier.length ? heardSoFar(earlier) : ''}<div class="top"><p class="eyebrow">${face('first-mate')}<span>First mate</span>${extra || (S.editing && !S.editing.quiz) ? '' : `<span class="steps">${at} of ${path.length}</span>`}</p><h1 tabindex="-1">${title}</h1>${line ? `<p class="line">${line}</p>` : ''}</div>`
  if (q.again) return planning.again(top, !extra && left().every(x => x === on))
  if (s === 'reading') return top(q.title, '') + `<div class="mine">${quote(a.words)}</div><p class="hint" role="status">First mate is reading this. You can leave; your answers are saved.</p>`
  // The last answer turns them all into decisions, so it says so first.
  const last = !extra && left().every(x => x === on), saves = S.editing ? (S.editing.warn ? `<span class="hint saves">${S.editing.warn}</span>` : '') : last || a.sent ? `<span class="hint saves">Saves your answer${last ? 's as decisions' : ' as a decision'} for ${ship}.</span>` : ''
  if (s === 'confirm') return top('Is this what you meant?', '') + `<div class="mine"><p class="understood">${e(said(on))}</p>${heard(on)?.adds ? `<p>${heard(on).adds}</p>` : ''}<small>${a.picks.length ? `You chose ${and(chose(on).map(o => o.title.toLowerCase()))} and wrote` : 'You wrote'}: “${e(a.words)}”</small></div><div class="foot">${saves}${act('meant', 'Yes' + key('⌘↵'), 'primary')}${act('reword', 'Say it another way', 'outline')}</div>`
  const type = q.several ? 'checkbox' : 'radio', shows = q.options.some(o => o.svg)
  S.art = q.options.filter(o => o.svg).map(o => ({ svg: o.svg, title: o.title }))
  const words = o => `<span><span class="name">${o.title}${o.rec ? ' <small data-recommended>Recommended</small>' : ''}</span>${o.text ? `<span class="about">${o.text}</span>` : ''}</span>`
  const alt = o => o.svg.match(/aria-label="([^"]*)"/)[1]
  let n = 0
  const option = o => { const input = `<input type="${type}" name="pick" value="${o.id}" ${a.picks.includes(o.id) ? 'checked' : ''}>`
    return shows ? `<div class="choice">${o.svg ? `<button type="button" data-picture="${n++}" aria-label="Enlarge: ${alt(o)}">${o.svg}</button>` : '<span class="nopic">No picture</span>'}<label data-option>${input}${words(o)}</label></div>` : `<label data-option>${input}${words(o)}</label>` }
  const changed = s === 'changed' ? `<p class="asked">First mate changed this question at 9:11 AM. ${a.was ? `Your old answer, “${e(a.was)}”, isn’t counted.` : ''}</p>` : ''
  const need = !a.picks.length && !a.words.trim()
  return `${top(s === 'changed' ? q.changed : q.title, changed ? '' : q.why)}${changed}<form class="answer" aria-label="Your answer">
    <fieldset class="options" ${shows ? `data-shows="${q.options.length}"` : ''}><legend class="${q.several ? '' : 'visually-hidden'}">${q.several ? 'Pick any' : q.title}</legend>${q.options.map(option).join('')}</fieldset>
    <label for="words" class="words">${q.several ? 'Anything to add?' : 'Or in your words'}</label><textarea id="words" class="short" rows="1" aria-describedby="missing">${e(a.words)}</textarea></form>
    <div class="foot">${s === 'nosave' ? '<p class="refused" id="said" tabindex="-1" role="alert"><strong>Not saved.</strong> Your answer is still here. Try again.</p>' : ''}${saves}${act('next', (a.sent ? 'Save' : last ? 'Finish' : 'Next') + key('⌘↵'), 'primary', `${need ? 'aria-disabled="true"' : ''} aria-describedby="missing"`)}${S.editing ? go('ship/detail?on=' + on, 'Cancel', 'quiet') : act('skip', 'Skip', 'quiet')}${go('out:Discussion', 'Discuss', 'quiet')}<span class="hint" id="missing" role="status"></span></div>`
}
function finishedQuiz() {
  const kept = path.filter(on => !Q[on].skipped), guess = skipped()
  return `<div class="top"><p class="eyebrow">${face('first-mate')}<span>First mate</span></p><h1 tabindex="-1">Thanks. I’ll plan from this.</h1></div>
  ${kept.length ? `<section aria-labelledby="saved"><h2 id="saved">Saved as decisions for ${ship} ${chip(kept.length)}</h2><ul class="heard">${kept.map(on => `<li><span>${quiz[on].title}</span><strong>${e(becomes(on))}</strong>${go('quiz/open?on=' + on, 'Change', 'link', `aria-label="Change: ${e(becomes(on))}"`)}</li>`).join('')}</ul><p class="hint">Later Voyages follow these${path.some(ended) ? ' answers' : ''}. ${rules() ? go('ship/open', 'All decisions', 'link') : ''}</p></section>` : ''}
  ${guess.length ? `<section aria-labelledby="guess"><h2 id="guess">You skipped, so First mate assumes</h2><ul class="plain">${guess.map(t => `<li>${t}</li>`).join('')}</ul></section>` : ''}
  ${skippedAgain()}<p class="then">${go('overview/none', 'Open Voyage', 'primary')}</p>`
}
const onward = on => { if (S.editing) return planning.saveChange(); const to = left().find(x => path.indexOf(x) > path.indexOf(on)) || left()[0]; return to ? move(`quiz/${S.status === 'offline' ? 'offline' : 'open'}?on=${to}`) : move('quiz/done') }
planning.act.next = () => {
  if (quiz[S.on].again) return planning.nextAgain()
  const on = S.on, a = answerOf(on), words = a.words.trim()
  if (!a.picks.length && !words) { $('#missing').textContent = 'Choose one, write one or skip.'; return $('.options input').focus() }
  a.skipped = false; a.was = ''
  if (words && S.status !== 'offline') {
    move('quiz/reading?on=' + on, 'h1')
    return setTimeout(() => S.screen === 'quiz' && S.status === 'reading' && S.on === on && move('quiz/confirm?on=' + on), 900)
  }
  a.sent = true
  return path.includes(on) ? onward(on) : move('quiz/open?on=' + on)
}
planning.act.meant = () => { const a = answerOf(S.on); a.sent = true; path.includes(S.on) ? onward(S.on) : move('quiz/open?on=' + S.on) }
planning.act.reword = () => { answerOf(S.on).sent = false; move('quiz/open?on=' + S.on, '#words') }
planning.act.unaside = () => { const a = answerOf(S.on); a.words = a.aside; a.picks = []; S.focus = '#words'; draw() }
planning.act.skip = () => { Q[S.on] = { picks: [], words: '', skipped: true, sent: true }; path.includes(S.on) ? onward(S.on) : 0 }

// The plan's Page says why the plan is what it is. The steps themselves stay in the plan. page.js draws it.

const pageName = () => inGarden() ? 'The spring issue' : 'Reminders before class'
const pageLink = (r = S.plan) => today() ? '' : `<p class="page-link">${go(S.later || [5, 6].includes(r) ? 'out:Page' : `page/${['plan', 'asked'].includes(S.status) || S.screen === 'sitting' ? 'open' : 'approved'}?plan=${r}`, icon('page') + ({ 5: clear, 6: cited }[r] || (S.later ? voyage : e(S.doc?.title || pageName()))), 'link')}<small>${S.later || [5, 6].includes(r) ? 'Why this plan' : 'Why this plan, sketches and your quiz answers'}</small></p>`
planning.act.replan = () => move(`page/asked?plan=${S.plan}`)

const guesses = r => assumptions(r).length && !today() ? `<section class="guesses" aria-labelledby="guesses"><h2 id="guesses">First mate assumed</h2><ul class="plain">${assumptions(r).map(t => `<li>${t}</li>`).join('')}</ul></section>` : ''

document.addEventListener('change', event => {
  const { name, value, checked } = event.target
  if (name !== 'pick') return
  const a = answerOf(S.on)
  if (quiz[S.on].again) { a.picks = [value]; S.focus = `.options [value=${value}]`; return draw() }
  a.picks = quiz[S.on].several ? quiz[S.on].options.map(o => o.id).filter(id => id === value ? checked : a.picks.includes(id)) : [value]
  $('[data-act=next]').removeAttribute('aria-disabled'); $('#missing').textContent = ''
  // A choice and words can't both be the answer to a choose-one question. The words are put aside, not lost.
  if (!quiz[S.on].several && a.words.trim()) { a.aside = a.words; a.words = $('#words').value = ''; $('#missing').innerHTML = `Your choice replaces your words. ${act('unaside', 'Use my words', 'link')}` }
  if (!a.picks.length && !a.words.trim()) $('[data-act=next]').setAttribute('aria-disabled', 'true')
})
document.addEventListener('input', event => {
  const { id, value } = event.target
  if (id === 'find') { S.find = value; $('#found').innerHTML = decisionRows() }
  if (id === 'ruling') S.ruling = value
  if (id === 'words' && S.screen === 'quiz') { const a = answerOf(S.on); a.words = value; $('#missing').textContent = ''; if (value.trim() && a.picks.length && !quiz[S.on].several) { a.picks = []; $('.options input:checked').checked = false; $('#missing').textContent = 'Your words replace the choice.' } const b = $('[data-act=next]'); b.toggleAttribute('aria-disabled', false); if (!value.trim() && !a.picks.length) b.setAttribute('aria-disabled', 'true') }
})
