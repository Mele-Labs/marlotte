'use strict'
// The plan's Page: one continuous text with a title, as workspace/browser/page-writer.ts writes one.
// That editor has five kinds of block. This adds two that hold no typed words: a sketch, and the quiz answers linked from Decisions.
{
  const labels = { paragraph: 'Paragraph', heading: 'Heading', bullet: 'Bullet', 'to-do': 'To-do', quote: 'Quote', sketch: 'Sketch', answers: 'Quiz answers' }
  // Typed at the start of a paragraph, or of a pasted line, these change its type.
  const typed = { '# ': 'heading', '## ': 'heading', '- ': 'bullet', '* ': 'bullet', '> ': 'quote', '[] ': 'to-do', '[ ] ': 'to-do', '[x] ': 'to-do' }
  const solid = b => ['sketch', 'answers'].includes(b.kind), listed = b => ['bullet', 'to-do'].includes(b.kind)
  let used = 0
  const block = (kind, text = '', more = {}) => ({ key: 'b' + ++used, kind, text, ...more })
  const sketch = o => o ? [block('sketch', o.title, { svg: o.svg })] : []
  const fresh = edited => ({ title: pageName(), blocks: inGarden() ? [
    block('heading', 'Why'), block('paragraph', 'Members like news from each other. A short issue gets read to the end.' + (edited ? ' Some asked for the plant swap first.' : '')),
    ...(live('how').length ? [block('heading', 'Sketch')] : []), ...sketch(live('how')[0]),
    block('heading', 'Your quiz answers'), block('answers'),
    block('heading', 'Left out for now'), block('bullet', 'A page for sponsors'), block('bullet', 'Last year’s photos')] : [
    block('heading', 'Why'), block('paragraph', 'Most missed classes are forgotten, not skipped. An evening reminder leaves time to plan the morning.' + (edited ? ' Some students asked for the room, too.' : '')),
    block('heading', 'Sketches'), ...sketch(live('how')[0]), ...sketch(quiz.two.options[0]),
    block('heading', 'Your quiz answers'), block('answers'),
    block('heading', 'Left out for now'), block('bullet', 'Letting students pick the hour'), block('bullet', 'Reminders in Spanish')] })

  const grip = (b, name) => `<button type="button" class="grip" data-grip="${b.key}" aria-label="Move ${name}" title="Drag to move. Arrow keys work too." aria-keyshortcuts="ArrowUp ArrowDown Delete"><svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">${[4, 8, 12].map(y => `<circle cx="6" cy="${y}" r="1.2"/><circle cx="10" cy="${y}" r="1.2"/>`).join('')}</svg></button>`
  function line(b) {
    const own = `data-page-block="${b.key}" data-block-kind="${labels[b.kind]}"`
    if (b.kind === 'sketch') return `<div ${own} role="group" aria-label="Sketch: ${e(b.text)}" contenteditable="false"><button type="button" data-picture="${S.art.push({ svg: b.svg, title: b.text }) - 1}" aria-label="Enlarge: ${b.svg.match(/aria-label="([^"]*)"/)[1]}">${b.svg}</button><p>${grip(b, 'sketch: ' + e(b.text))}<span>${e(b.text)}</span></p></div>`
    if (b.kind === 'answers') return `<div ${own} role="group" aria-label="Quiz answers" contenteditable="false"><p class="linked">${icon('decided')}<span>${rules() ? `Linked from ${go('ship/open', 'Decisions', 'link')}` : 'Your quiz answers'}</span>${grip(b, 'quiz answers')}</p><ul class="heard">${path.map(on => `<li><span>${quiz[on].title}</span><strong>${e(said(on))}</strong></li>`).join('')}</ul></div>`
    const role = b.kind === 'heading' ? 'role="heading" aria-level="2"' : b.kind === 'quote' ? 'role="blockquote"' : listed(b) ? 'role="listitem"' : ''
    const hint = b.kind === 'paragraph' ? 'Start writing…' : b.kind === 'bullet' ? 'List item' : labels[b.kind]
    return `<div ${own} ${role}>${b.kind === 'to-do' ? `<input type="checkbox" contenteditable="false" tabindex="-1" title="Done (⌘↩)" aria-label="${e(b.text) || 'To-do'}" ${b.done ? 'checked' : ''}>` : ''}<div data-words data-hint="${hint}" ${b.text ? '' : 'data-empty'}>${e(b.text)}${!b.text || b.text.endsWith('\n') ? '<br>' : ''}</div></div>`
  }
  // Items one after another are one list, and sketches one after another are one row.
  function lines() {
    S.art = []
    const group = b => listed(b) ? 'role="list"' : b.kind === 'sketch' ? 'class="pictures" contenteditable="false"' : ''
    return S.doc.blocks.map((b, i, all) => { const g = group(b), html = line(b)
      return (g && (!i || group(all[i - 1]) !== g) ? `<div ${g}>` : '') + html + (g && (!all[i + 1] || group(all[i + 1]) !== g) ? '</div>' : '') }).join('')
  }

  function standing() {
    const s = S.status, before = ['open', 'offline'].includes(s), n = plans[S.plan].length
    const plan = go(before ? `sitting/open?on=${{ 1: 'plan1', 4: 'change' }[S.plan] || 'plan2'}` : 'overview/work', `${n}-step plan`, 'link')
    const words = before ? `The ${plan} is waiting for you.` : s === 'edited' ? `You edited this after approving the ${plan}. The steps haven’t changed.` : s === 'asked' ? `First mate has your edit. The ${plan} stays as it is until you approve a new one.` : `You approved the ${plan} at ${approvedAt()}. Editing this Page doesn’t change it.`
    return `<div class="binding" role="status"><p>${words}</p>${s === 'edited' ? act('replan', 'Ask for a new plan', 'outline') : ''}</div>`
  }
  planning.page = () => {
    const s = S.status, top = `<div class="top"><p class="eyebrow">Page</p><h1 tabindex="-1">${pageName()}</h1></div>`
    if (today()) return top + `<p class="unavailable">A plan can’t be linked to a Page yet.</p><p class="then">${go('overview/work', 'Open Voyage', 'outline')}</p>`
    if (s === 'loading') return top + loading
    if (s === 'failed') return top + failed
    sampleAnswers()
    if (!S.doc || (['edited', 'asked'].includes(s) && !past.length)) { S.doc = fresh(['edited', 'asked'].includes(s)); past = []; ahead = [] }
    return `${s === 'offline' ? '<p class="notice" role="status"><strong>Connection lost.</strong> You can keep writing. Changes stay on this Mac until you’re back.</p>' : s === 'nosave' ? '<p class="notice" role="alert"><strong>Your last change isn’t saved.</strong> It’s still here, and Marlotte will try again.</p>' : ''}${standing()}
    <h1 class="visually-hidden" tabindex="-1">${e(S.doc.title) || 'Untitled'}</h1>
    <div class="writing"><textarea id="page-title" rows="1" aria-label="Page title" placeholder="Untitled">${e(S.doc.title)}</textarea>
    <div data-page-text contenteditable="true" spellcheck="true" role="textbox" aria-multiline="true" aria-label="Page text">${lines()}</div><i class="drop" hidden></i><p class="visually-hidden" id="page-said" role="status"></p></div>`
  }

  // Every change is one step of undo, with the caret on both sides of it, or joins the typing before it in the same word.
  let past = [], ahead = [], was = '', run, before, composing = false
  const body = () => $('[data-page-text]'), title = () => $('#page-title')
  const find = key => S.doc.blocks.findIndex(b => b.key === key)
  const caret = (key, at) => ({ a: { key, at }, f: { key, at } })
  const flat = ({ a, f }) => a.key === f.key && a.at === f.at
  const set = (blocks, key, more) => blocks.map(b => b.key === key ? { ...b, ...more } : b)
  function change(doc, from, to, joins) {
    if (joins && past.length) past.at(-1).to = to
    else past.push({ doc: S.doc, from, to })
    ahead = []; S.doc = doc; stands()
  }
  // Editing an approved plan's Page says so above it, until every edit is undone. It changes nothing else.
  function stands() {
    const to = past.length ? (['approved', 'asked'].includes(S.status) ? 'edited' : '') : S.status === 'edited' && was
    if (!to) return
    was = to === 'edited' ? S.status : ''; S.status = to; history.replaceState(null, '', url(`page/${to}?plan=${S.plan}`))
    $('.binding').outerHTML = standing(); $('#bar').innerHTML = bar()
  }
  const redraw = to => { body().innerHTML = lines(); title().value = S.doc.title; select(to) }
  // The Page always ends in a line to write on.
  function shape(blocks, from, to, joins) {
    if (!blocks.length || solid(blocks.at(-1))) blocks = [...blocks, block('paragraph')]
    change({ ...S.doc, blocks }, from, to, joins); run = undefined; redraw(to)
  }
  function step(one, two, side) {
    const last = composing ? undefined : one.pop()
    if (!last) return
    two.push({ ...last, doc: S.doc }); S.doc = last.doc; run = undefined; stands(); redraw(last[side])
  }
  function select({ a, f }) {
    if (!a.key) { title().focus(); return title().setSelectionRange(a.at, f.at) }
    const at = p => { const words = body().querySelector(`[data-page-block="${p.key}"] [data-words]`), node = words?.firstChild; return words && (node?.nodeType === 3 ? [node, Math.min(p.at, node.length)] : [words, 0]) }
    if (!at(a) || !at(f)) return body().querySelector(`[data-grip="${f.key}"]`)?.focus()
    body().focus({ preventScroll: true })
    getSelection().setBaseAndExtent(...at(a), ...at(f))
    body().querySelector(`[data-page-block="${f.key}"]`).scrollIntoView({ block: 'nearest' })
  }
  function point(node, offset, end) {
    const words = (node.nodeType === 1 ? node : node.parentElement).closest('[data-words]'), range = document.createRange(), key = el => el.parentElement.dataset.pageBlock
    if (words) { range.setStart(words, 0); range.setEnd(node, offset); return { key: key(words), at: range.toString().length } }
    range.setStart(node, offset)
    const all = [...body().querySelectorAll('[data-words]')], after = all.findIndex(x => range.comparePoint(x, 0) >= 0)
    const back = after < 0 || (end && after > 0), el = back ? all.at(after < 0 ? -1 : after - 1) : all[after]
    return { key: key(el), at: back ? el.textContent.length : 0 }
  }
  function place() {
    const s = getSelection()
    if (!s.anchorNode || !body()?.contains(s.anchorNode) || !body().contains(s.focusNode) || !body().querySelector('[data-words]')) return
    const back = s.direction === 'backward', a = point(s.anchorNode, s.anchorOffset, !s.isCollapsed && back)
    return { a, f: s.isCollapsed ? a : point(s.focusNode, s.focusOffset, !back) }
  }
  const ordered = ({ a, f }) => (find(a.key) - find(f.key) || a.at - f.at) > 0 ? [f, a] : [a, f]
  // The blocks without what is between two points, sketches included, and where that leaves the caret.
  function cut([from, to]) {
    const all = S.doc.blocks, i = find(from.key), j = find(to.key), head = all[i].text.slice(0, from.at), tail = all[j].text.slice(to.at)
    const stays = i !== j && !head && tail ? all[j] : all[i]
    const blocks = [...all.slice(0, i), { ...stays, text: head + tail }, ...all.slice(j + 1)]
    // With nothing left at all, the Page starts again as plain text.
    if (i !== j && blocks.length === 1 && !head && !tail) blocks[0].kind = 'paragraph'
    return { blocks, i, head, tail, at: { key: stays.key, at: head.length } }
  }
  function put(text, from) {
    const { blocks, at, head, tail } = cut(ordered(from))
    shape(set(blocks, at.key, { text: head + text + tail }), from, caret(at.key, at.at + text.length))
  }
  function enter(from) {
    const { blocks, i, head, tail } = cut(ordered(from)), b = blocks[i]
    if (listed(b) && !b.text) return shape(set(blocks, b.key, { kind: 'paragraph' }), from, caret(b.key, 0))
    const other = block(listed(b) ? b.kind : 'paragraph', head || !tail ? tail : ''), above = !head && tail
    const next = above ? [other, b] : [{ ...b, text: head }, other]
    shape([...blocks.slice(0, i), ...next, ...blocks.slice(i + 1)], from, caret(next[1].key, 0))
  }
  function erase(event, from) {
    if (!flat(from)) return put('', from)
    const { key, at } = from.f, all = S.doc.blocks, i = find(key), b = all[i], back = !event.inputType.endsWith('Forward'), last = all[i - 1], next = all[i + 1]
    if (back && !at) {
      if (b.kind !== 'paragraph') return shape(set(all, key, { kind: 'paragraph' }), from, from)
      // Beside a sketch, the first press takes it up. A second one deletes it.
      if (last && solid(last)) return select(caret(last.key, 0))
      return last && shape(set(all.filter(x => x !== b), last.key, { text: last.text + b.text }), from, caret(last.key, last.text.length))
    }
    if (!back && at === b.text.length) return !next ? 0 : solid(next) ? select(caret(next.key, 0)) : put('', { a: from.f, f: { key: next.key, at: 0 } })
    const [range] = event.getTargetRanges()
    if (!range) return
    const one = point(range.startContainer, range.startOffset), two = point(range.endContainer, range.endOffset, true)
    const start = one.key === key ? Math.min(one.at, at) : 0, end = two.key === key ? Math.max(two.at, at) : b.text.length
    const joins = run?.kind === event.inputType && run.key === key && run.at === at && event.timeStamp - run.time < 1000
    shape(set(all, key, { text: b.text.slice(0, start) + b.text.slice(end) }), from, caret(key, start), joins)
    run = { key, kind: event.inputType, at: start, time: event.timeStamp }
  }
  function paste(raw, from) {
    const rows = raw.replace(/\r\n?/g, '\n').split('\n').filter(x => x.trim()).map(x => { const mark = /^\s*(?:[-*] (?=\[[ xX]?\] ))?(\[[ xX]?\] |##? |[>*-] )/.exec(x); return mark ? { kind: typed[mark[1].toLowerCase()], text: x.slice(mark[0].length), done: /x/i.test(mark[1]) } : { text: x } })
    if (!rows.length) return
    const { blocks, i, head, tail } = cut(ordered(from)), b = blocks[i]
    if (rows.length === 1 && (head || !rows[0].kind)) return put(rows[0].kind ? raw.trim() : rows[0].text, from)
    const made = rows.map(r => block(r.kind || (listed(b) ? b.kind : 'paragraph'), r.text, { done: r.done })), end = made.at(-1), length = end.text.length
    end.text += tail
    shape([...blocks.slice(0, i), ...(head ? [{ ...b, text: head }] : []), ...made, ...blocks.slice(i + 1)], from, caret(end.key, length))
  }
  function convert(event) {
    const at = place()?.f, b = at && S.doc.blocks[find(at.key)], sign = b?.text.slice(0, at.at), kind = typed[sign?.toLowerCase()]
    if (event.data === ' ' && kind && (b.kind === 'paragraph' || (b.kind === 'bullet' && kind === 'to-do'))) shape(set(S.doc.blocks, b.key, { kind, text: b.text.slice(sign.length), done: /x/i.test(sign) }), caret(b.key, sign.length), caret(b.key, 0))
  }

  // Sketches and the answers move by their handle: dragged, or with the arrow keys.
  function shift(key, to) {
    const all = S.doc.blocks, i = find(key), b = all[i]
    if (to < 0 || to > all.length || to === i || to === i + 1) return
    const rest = all.filter(x => x !== b); rest.splice(to > i ? to - 1 : to, 0, b)
    shape(rest, caret(key, 0), caret(key, 0))
    const above = S.doc.blocks[find(key) - 1]
    $('#page-said').textContent = above ? `Moved below ${above.text || labels[above.kind]}.` : 'Moved to the top.'
  }
  let drag
  function target(x, y) {
    const lines = [...body().querySelectorAll('[data-page-block]')], moving = S.doc.blocks[find(drag.key)].kind === 'sketch', spots = [], home = $('.writing').getBoundingClientRect(), text = body().getBoundingClientRect()
    lines.forEach((el, i) => {
      const r = el.getBoundingClientRect(), row = el.closest('.pictures')?.getBoundingClientRect()
      if (row && moving && y > r.top && y < r.bottom) for (const [n, at] of [[i, r.left - 8], [i + 1, r.right + 8]]) spots.push({ n, d: Math.abs(x - at) - 1e4, box: [at - home.left - 1, r.top - home.top, 2, r.height] })
      const outer = row || r, first = !row || !lines[i - 1]?.closest('.pictures'), last = !row || !lines[i + 1]?.closest('.pictures')
      for (const [n, at] of [...(first ? [[i, outer.top]] : []), ...(last ? [[i + 1, outer.bottom]] : [])]) spots.push({ n, d: Math.abs(y - at), box: [text.left - home.left, at - home.top - 1, text.width, 2] })
    })
    return spots.sort((a, b) => a.d - b.d)[0]
  }
  function drop() {
    $('.drop')?.setAttribute('hidden', ''); body()?.querySelector('[data-dragging]')?.removeAttribute('data-dragging')
    const was = drag; drag = undefined
    return was
  }
  const on = (type, does) => document.addEventListener(type, event => S.screen === 'page' && body() && does(event, event.target))
  on('pointerdown', (event, t) => {
    const handle = t.closest('[data-grip]')
    if (!handle || event.button) return
    event.preventDefault(); handle.focus({ preventScroll: true }); handle.setPointerCapture(event.pointerId)
    drag = { key: handle.dataset.grip, x: event.clientX, y: event.clientY }
  })
  on('pointermove', event => {
    if (!drag || (!drag.to && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5)) return
    const main = $('main'), seen = main.getBoundingClientRect()
    if (event.clientY > seen.bottom - 40) main.scrollTop += 10
    if (event.clientY < seen.top + 40) main.scrollTop -= 10
    drag.to = target(event.clientX, event.clientY)
    body().querySelector(`[data-page-block="${drag.key}"]`).dataset.dragging = ''
    const [left, top, width, height] = drag.to.box
    $('.drop').hidden = false; Object.assign($('.drop').style, { left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px' })
  })
  on('pointerup', () => { const was = drop(); if (was?.to) shift(was.key, was.to.n) })
  on('pointercancel', drop)

  on('beforeinput', (event, t) => {
    if (t === title()) { before = { a: { key: '', at: t.selectionStart }, f: { key: '', at: t.selectionEnd } }; if (event.inputType === 'insertLineBreak') event.preventDefault(); return }
    if (t !== body() || composing) return
    const at = place(), kind = event.inputType, text = event.data ?? event.dataTransfer?.getData('text/plain')
    if (!at) return event.preventDefault()
    before = at
    if (kind === 'insertText' && flat(at) && text && !text.includes('\n')) return
    event.preventDefault()
    if (kind === 'insertParagraph') enter(at)
    else if (kind === 'insertLineBreak') put('\n', at)
    else if (kind.startsWith('delete')) erase(event, at)
    else if (kind === 'insertFromPaste') paste(text || '', at)
    else if (text && kind.startsWith('insert')) {
      const [range] = event.getTargetRanges()
      put(text, range ? { a: point(range.startContainer, range.startOffset), f: point(range.endContainer, range.endOffset, true) } : at)
      convert(event)
    }
  })
  function typing(event, doc, at, text) {
    const word = /\S.*\s\S$/s.test(text.slice(run?.from ?? 0, at.f.at))
    const joins = composing ? run?.composing : run?.kind === event.inputType && run.key === at.f.key && !word && flat(before) && before.f.at === run.at && event.timeStamp - run.time < 1000
    change(doc, before, at, joins)
    run = { key: at.f.key, kind: event.inputType, from: joins ? run.from : before.f.at, at: at.f.at, time: event.timeStamp, composing }
    before = at
  }
  on('input', (event, t) => {
    if (t === title()) { const text = t.value.replace(/\n/g, ' '); if (text !== t.value) t.value = text; return typing(event, { ...S.doc, title: text }, { a: { key: '', at: t.selectionStart }, f: { key: '', at: t.selectionEnd } }, text) }
    const at = t === body() && place()
    if (!at) return
    const words = body().querySelector(`[data-page-block="${at.f.key}"] [data-words]`), text = words.textContent
    if (S.doc.blocks[find(at.f.key)].text !== text) typing(event, { ...S.doc, blocks: set(S.doc.blocks, at.f.key, { text }) }, at, text)
    words.toggleAttribute('data-empty', !text)
    if (!composing && event.inputType === 'insertText') convert(event)
  })
  on('compositionstart', (event, t) => { if (t === body()) { const at = place(); if (at && !flat(at)) put('', at); before = place() } composing = true; run = undefined })
  on('compositionend', () => { composing = false; run = undefined })
  on('change', (event, t) => { const key = t.type === 'checkbox' && t.closest('[data-page-block]')?.dataset.pageBlock; if (key) { const at = place() || caret(key, 0); shape(set(S.doc.blocks, key, { done: t.checked }), at, at) } })
  on('dragstart', event => event.target.nodeType === 1 && !body().contains(event.target) || event.preventDefault())
  on('keydown', (event, t) => {
    const command = event.metaKey || event.ctrlKey, key = event.key, inside = body().contains(t)
    if (key === 'Escape' && drag) return drop()
    if (command && key.toLowerCase() === 'z' && (inside || t === title())) { event.preventDefault(); return event.shiftKey ? step(ahead, past, 'to') : step(past, ahead, 'from') }
    if (event.isComposing) return
    const held = t.dataset.grip, move = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 2, ArrowRight: 2 }[key], all = S.doc.blocks
    if (held && !command) {
      const i = find(held)
      if (move) { event.preventDefault(); return shift(held, i + move) }
      if (key === 'Enter') { event.preventDefault(); const b = block('paragraph'); return shape([...all.slice(0, i + 1), b, ...all.slice(i + 1)], caret(held, 0), caret(b.key, 0)) }
      if (key === 'Backspace' || key === 'Delete') {
        event.preventDefault()
        const to = all.slice(0, i).findLast(b => !solid(b)) || all.slice(i + 1).find(b => !solid(b))
        shape(all.filter(b => b.key !== held), caret(held, 0), to ? caret(to.key, to.text.length) : caret(held, 0))
        $('#page-said').textContent = 'Deleted. ⌘Z brings it back.'
      }
      return
    }
    if (t === title() && !command && (key === 'Enter' || (['ArrowDown', 'ArrowRight'].includes(key) && t.selectionStart === t.value.length))) {
      event.preventDefault()
      if (!solid(all[0])) return select(caret(all[0].key, key === 'Enter' ? all[0].text.length : 0))
      const b = block('paragraph'), at = { key: '', at: t.value.length }
      return shape([b, ...all], { a: at, f: at }, caret(b.key, 0))
    }
    if (t !== body()) return
    const at = place()
    if (command && key === 'Enter' && at) {
      const [one, two] = ordered(at), picked = all.slice(find(one.key), find(two.key) + 1).filter(b => b.kind === 'to-do'), done = picked.some(b => !b.done)
      return picked.length && shape(all.map(b => picked.includes(b) ? { ...b, done } : b), at, at)
    }
    if (!command && !event.shiftKey && ['ArrowLeft', 'ArrowUp'].includes(key) && at && flat(at) && !at.f.at && at.f.key === all[0].key) { event.preventDefault(); run = undefined; const end = key === 'ArrowLeft' ? title().value.length : 0; select({ a: { key: '', at: end }, f: { key: '', at: end } }) }
  })
}
