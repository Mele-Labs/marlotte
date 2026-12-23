'use strict'
// Compiled only into the disposable review source stage. No provider.
const {enrolledReview} = require('./pilot-turn.cjs')
const original = [
  'module.exports = function visible(change, step) {',
  '  return change.step === step.id',
  '}', ''
].join('\n')
function proposal(source) {
  if (source.relative !== 'review-policy.cjs' || source.text !== original)
    throw Error('Unexpected exercise input')
  return [
    'module.exports = function visible(change, step) {',
    '  if (!change || !step || !step.assignment) return false',
    "  if (step.status !== 'running') return false",
    '  return change.step === step.id &&',
    '    change.revision === step.revision &&',
    '    change.voyage === step.voyage &&',
    '    change.entry === step.assignment.entry',
    '}', ''
  ].join('\n')
}
// The verifier independently matches every path and byte before preview.
function visibilityProposal() {
  return [proposal({relative:'review-policy.cjs',text:original}),
    'module.exports = ({voyage, revision, step, entry}) =>\n  JSON.stringify([voyage, revision, step, entry])\n',
    "const visible = require('./policy.cjs')\nmodule.exports = (change, step) =>\n  visible(change, step) ? 'Review change' : 'Assignment changed'\n"]
}
// Only the standalone test harness supplies a worker. The staged desktop has
// no launcher. Never derive executable options or expected bytes from the UI.
function menu(journal,focused,dialog,fixture) {
  async function start(work,group,picker) {
    if (fixture === undefined) return work.sample(group ? visibilityProposal : proposal,picker,show,group)
    const expected = group ? [
      {relative:'policy.cjs',text:original},
      {relative:'review-key.cjs',text:'module.exports = change => change.step\n'},
      {relative:'status.cjs',text:"module.exports = 'Ready'\n"}
    ] : {relative:'review-policy.cjs',text:original}
    const {stream,driver} = fixture(group)
    return work.exchange(expected,stream,driver,picker,show,group)
  }
  let active
  const pick = (win,opts) => dialog.showOpenDialog(win,{...opts,title:'Offline sample · Select review-policy.cjs'})
  const show = (win,opts) => dialog.showMessageBox(win,{...opts,message:'Offline sample · '+opts.message})
  async function choose(parent,rows,signal) {
    // Keep untrusted step names out of the actions. Every button names
    // a plan position, including when several steps have the same title.
    for (let start=0; !signal.aborted && focused(parent);) {
      const page=rows.slice(start,start+3)
      const buttons=['Cancel',...page.map(r=>'Step '+r.number)]
      if (rows.length>3) buttons.push(start+3<rows.length?'More steps':'First steps')
      const detail=page.map(r=>'Step '+r.number+'   '+JSON.stringify(r.title)
        .replace(/[\p{Cf}\p{Zl}\p{Zp}]/gu, '�')).join('\n\n')
      const {response}=await show(parent,{type:'question',message:'Which Engineer step do you want to review?',
        detail,buttons,defaultId:0,cancelId:0,signal})
      if (signal.aborted || !focused(parent) || !Number.isSafeInteger(response) ||
          response<=0 || response>=buttons.length) return null
      if (response<=page.length) return start+response-1
      start=start+3<rows.length?start+3:0
    }
    return null
  }
  async function begin(parent,resume,group=false) {
    if (!parent || active || !focused(parent)) return false
    const controller = new AbortController()
    const session = active = {parent,controller}
    const stop = () => controller.abort()
    parent.once('closed',stop)
    try {
      const choice = await journal.pilotChoice((rows,signal)=>choose(parent,rows,AbortSignal.any([controller.signal,signal])))
      if (!choice || controller.signal.aborted || !focused(parent)) return false
      const work = enrolledReview(journal,choice,{parent,signal:controller.signal,
        current:()=>!parent.isDestroyed(),task:'Review the sample visibility rule'})
      session.work = work
      const picker = group ? (win,opts)=>dialog.showOpenDialog(win,{...opts,
        title:'Select policy.cjs, review-key.cjs and status.cjs'}) : pick
      const result = resume
        ? await work.resume(show,picker,group ? undefined : proposal,group ? 3 : 1,group)
        : await start(work,group,picker)
      return result.status === 'staged'
    } catch {
      if (!controller.signal.aborted && focused(parent)) {
        try {
          await dialog.showMessageBox(parent,{message:'Offline review unavailable',
            detail:'Check the running Engineer step and its selected files. If a copy already exists, choose Reopen private copy.'})
        } catch {}
      }
      return false
    } finally {
      session.work?.stop()
      parent.removeListener('closed',stop)
      active = undefined
    }
  }
  return {label:'Crew',submenu:[
    {label:'Start offline sample…',click:(_,win)=>begin(win,false)},
    {label:'Review proposed change…',click:(_,win)=>!!win && win===active?.parent && focused(win) &&
      !!active.work?.decisionItem().click(null,win)},
    {label:'Reopen private copy…',click:(_,win)=>begin(win,true)},
    {label:'Cancel offline review',click:(_,win)=>{
      if (!win || !focused(win)) return
      if (win === active?.parent) active.controller.abort()
      else journal.cancelReplay(win.webContents)
    }},
    {label:'Start visibility sample (3 files)…',click:(_,win)=>begin(win,false,true)},
    {label:'Reopen visibility sample (3 files)…',click:(_,win)=>begin(win,true,true)},
  ]}
}
// Presentation hint only. Every reopen still picks the files and rechecks
// custody. Never ask the renderer to identify executable sample contents.
function reopenSample(change) {
  if (Array.isArray(change)) return require('./pilot-example.cjs').matches(change) ? 'visibility' : undefined
  if (change.relative==='review-policy.cjs' && change.oldText===original &&
      change.newText===proposal({relative:change.relative,text:original})) return 'policy'
}
module.exports = {menu,original,reopenSample,visibilityProposal}
