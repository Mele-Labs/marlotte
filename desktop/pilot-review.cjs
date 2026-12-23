'use strict'
// Main process only. No renderer-provided answers, paths, commands or verifier.
// Caller owns the exclusive lease and invalidates current() when it ends.
const { select, recover } = require('./pilot-change.cjs')
const { checkJavaScript } = require('./pilot-check.cjs')
const openDialog = (parent, options) => require('electron').dialog.showMessageBox(parent, options)
const active = new WeakSet()
const MAX_PAGES = 4

// Preserve line terminators so a final newline change
// is visible. Escape non-ASCII, controls and backslashes unambiguously.
function lines(text) {
  return text.match(/[^\n]*\n|[^\n]+$/g) || []
}
function quote(line) {
  return JSON.stringify(line).replace(/[^ -~]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
}
function pages(oldText, newText) {
  const a = lines(oldText), b = lines(newText)
  let start = 0, left = a.length, right = b.length
  while (start < left && start < right && a[start] === b[start]) start++
  while (left > start && right > start && a[left-1] === b[right-1]) { left--; right-- }
  // Match the read-only view's bounded longest common subsequence and
  // deletion-first tie break. Main must derive the changes from its own bytes.
  // Above the comparison limit, display the full replacement or refuse it.
  const h = left-start, w = right-start
  const best = h && w && h*w<=1e6 ? new Uint16Array((h+1)*(w+1)) : null
  const at = (i,j) => (i-start)*(w+1)+j-start
  if (best) for (let i=left-1;i>=start;i--) for (let j=right-1;j>=start;j--) {
    best[at(i,j)] = a[i]===b[j] ? best[at(i+1,j+1)]+1 : Math.max(best[at(i+1,j)],best[at(i,j+1)])
  }
  const rows = []
  function emit(mark,src,n) {
    const value=quote(src[n])
    for (let i=0;i<value.length;i+=42)
      rows.push(mark+' '+(n+1)+(i?' cont.  ':'  ')+value.slice(i,i+42))
  }
  let i=start, j=start
  while (i<left || j<right) {
    if (best && i<left && j<right && a[i]===b[j]) {
      const first=i
      do { i++; j++ } while (i<left && j<right && a[i]===b[j])
      rows.push('… '+(i-first)+(i-first===1?' unchanged line':' unchanged lines')+' …')
      continue
    }
    if (j>=right || (i<left && (!best || best[at(i+1,j)]>=best[at(i,j+1)])))
      emit('−',a,i++)
    else emit('+',b,j++)
  }
  const result = []
  for (let i = 0; i < rows.length; i += 8) result.push(rows.slice(i, i+8).join('\n'))
  return result
}

function prepare({parent, root, relative, stage, current, signal, assignmentKey, present, preview, expectedPair, confirm, expectedProposal, example, validateHistory, link}, show, recovering) {
  const valid = () => !signal?.aborted && !parent.isDestroyed() && current() === true
  const showSheet = async (message, detail, action) => {
    if (!valid()) return false
    const controller = new AbortController()
    const cancel = () => controller.abort()
    signal?.addEventListener('abort', cancel, {once:true})
    parent.once('close', cancel)
    parent.once('closed', cancel)
    try {
      const answer = await show(parent, {
        type:'question', title:'Marlotte', message, detail, buttons:['Deny',action],
        defaultId:0, cancelId:0, signal:controller.signal,
      })
      return !controller.signal.aborted && valid() && answer?.response === 1
    } catch { return false }
    finally {
      signal?.removeEventListener('abort', cancel)
      parent.removeListener('close', cancel)
      parent.removeListener('closed', cancel)
    }
  }
  const prompt = async (p,revalidate) => {
    // The preview and each native sheet yield to other work. Recheck every
    // selected source and any saved copies before showing the next question.
    const ask = (...args) => {
      revalidate()
      return showSheet(...args)
    }
    if (p.changes) {
      if (expectedProposal) throw Error('Single file exercise only')
      const list = p.changes.map(c=>c.relative+'  ·  '+c.after.slice(0,12)).join('\n')
      if (example && p.kind!=='syntax' && !require('./pilot-example.cjs').matches(p.changes))
        throw Error('Unexpected exercise copies')
      if (p.kind === 'behavior') {
        if (!example || !await ask('Test the visibility rule offline?',
          'Run seven cases against the built-in original and proposed modules. All three files must match the saved example exactly. No network or checkout writes.', 'Test once')) return 'deny'
      } else if (p.kind === 'syntax') {
        if (!await ask('Check syntax in all '+p.changes.length+' private copies?',
          list+'\n\nParse each file offline with JavaScriptCore. No code runs. Behavior remains untested.', 'Check once')) return 'deny'
      } else {
        const files = p.changes.map(c=>({...c,copy:'proposed',check:'not-run'}))
        const sheets = files.map(c=>pages(c.oldText,c.newText))
        // Share the existing screen budget across the selected files. Every
        // file must still have a change, and no page may be skipped.
        const total = sheets.reduce((n,rows)=>n+rows.length,0)
        if (sheets.some(rows=>!rows.length) || total > MAX_PAGES * files.length)
          throw Error('Change exceeds review limit. Ask for a smaller change.')
        if (!recovering && preview && (await preview(files)!==true || !valid())) return 'deny'
        for (const [i,rows] of sheets.entries()) {
          for (const [j,row] of rows.entries()) {
            if (!await ask('File '+(i+1)+' of '+files.length+' · '+files[i].relative,
              '− Original    + Private copy    ·    '+(j+1)+' of '+rows.length+'\n\n'+row,'Next change')) return 'deny'
          }
        }
        if (!await ask((recovering?'Reopen ':'Stage ')+files.length+' private copies together?',
          list+'\n\nThe originals stay unchanged.',recovering?'Review check':'Stage copies once')) return 'deny'
      }
      if (confirm) await confirm()
      return 'allow-once'
    }
    if (p.kind === 'stage' || p.kind === 'resume') {
      if (expectedProposal && expectedProposal({relative,text:p.oldText}) !== p.newText)
        throw Error('Unexpected exercise copy')
      const chunks = pages(p.oldText, p.newText)
      if (chunks.length > MAX_PAGES)
        throw Error('This change exceeds four review screens. Ask for a smaller change.')
      if (!chunks.length) return 'deny'
      if (p.kind === 'stage' && preview) {
        const shown = await preview({relative,oldText:p.oldText,newText:p.newText,copy:'proposed',check:'not-run'})
        if (shown !== true || !valid()) return 'deny'
      }
      for (let i = 0; i < chunks.length; i++) {
        const last = i === chunks.length - 1
        const title = (recovering ? 'Reopen ' : 'Review ') + relative + (chunks.length > 1 ? ' (' + (i+1) + '/' + chunks.length + ')' : '')
        const detail = '− Original    + Proposed    ·    Line numbers and quoted text\n\n' +
          chunks[i] + (recovering ? '\n\nThis private copy is already staged. Review it again before checking.' : '\n\nOnly a private copy will change. Your source stays untouched.')
        if (!await ask(title, detail, last ? (recovering ? 'Review check' : 'Stage copy once') : 'Next change')) return 'deny'
      }
      if (confirm) await confirm()
      return 'allow-once'
    }
    if (p.kind !== 'syntax') return 'deny'
    const detail = relative + '\nCopy ID  ' + p.after.slice(0,16) +
      '\n\nParse this copy as CommonJS with JavaScriptCore offline. This does not run the code or test its behavior. Denying skips this check.'
    if (!await ask('Check the staged copy’s syntax?', detail, 'Check once')) return 'deny'
    if (confirm) await confirm()
    return 'allow-once'
  }
  const turn = (recovering ? recover : select)({root,relative,stage,current:valid,prompt,checkJavaScript,checkExample:example ? require('./pilot-check.cjs').checkExample : undefined,assignmentKey,present,beforePublish:confirm,expectedPair,validateHistory,link})
  async function exclusive(run) {
    if (active.has(parent)) throw Error('A review is already open')
    active.add(parent)
    try { return await run() } finally { active.delete(parent) }
  }
  return Object.freeze(recovering ? {resume:()=>exclusive(turn.resume),assertSaved:turn.assertSaved} :
    {source:turn.source,assertSelected:turn.assertSelected,propose:text=>exclusive(()=>turn.propose(text))})
}
const review = (options,show = openDialog) => prepare(options,show,false)
const reopen = (options,show = openDialog) => prepare(options,show,true)
module.exports = { review, reopen, pages }
