import type { WorkView, WorkState } from '../application/assignment'
import {escape as e, icon, button} from '../design/ui'
import type {Word} from '../model/words'

export const running = (s:WorkState) => ['accepted','investigating','changed','verifying','blocked'].includes(s)
export function headline(view:WorkView) {
  const s=view.snapshot
  if (view.prerequisite) return view.prerequisite
  switch(s.state) {
    case 'idle': return 'Development assignment'
    case 'review': return s.verification==='passed'?'Ready for review':'Verification unconfirmed'
    case 'blocked': return view.decision?(view.fixture?'Decision example':'Needs your decision'):'Work paused'
    case 'interrupted': return 'Stopped'
    case 'uncertain': return 'Outcome unconfirmed'
    default: return s.events.at(-1)?.detail ?? 'Waiting for an update'
  }
}

export function disposableScope(view:WorkView) {
  const s=view.snapshot
  return `<strong>${e(s.repository)}</strong>
    <p>${view.fixture?'Offline provider with a disposable repository.':view.restored?'Saved assignment. No provider connected.':'One Codex assignment in the disposable repository.'}</p>
    ${view.exampleBody?'<strong>Instruction</strong><p>'+e(view.exampleBody)+'</p>':''}
    <strong>Permissions and checks</strong>
    <ul>${s.requirements.map(x=>'<li>'+e(x)+'</li>').join('')}</ul>
    <strong>Destination</strong>
    <p>${e(s.agent)} · ${e(s.connection)}<br>${e(s.destination)}</p>
    <details><summary>Starting revision</summary><small>${e(s.base)}</small></details>`
}
function review(view:WorkView) {
  const s=view.snapshot, evidence=view.review
  if (s.verification!=='passed' || !s.tree) return '<p>Verification unconfirmed.</p>'
  if (evidence?.tree!==s.tree) return '<p>Changed files · '+s.files.map(e).join(', ')+
    '</p>'+(s.patch && s.checkpoint ? '<details class="review"><summary>'+icon('chevd')+'Inspect changes</summary><pre tabindex="0"><code>'+e(s.patch)+'</code></pre></details>' :
    '<p>Change details unavailable for this revision.</p>')+'<p>Owner acceptance pending</p>'
  const files=s.files.map(path=>{
    const change=evidence.changes.find(x=>x.file===path)
    return '<details><summary>'+icon('chevd')+icon('file')+e(path)+'</summary>'+
      (change?'<pre tabindex="0"><code>'+e(change.patch)+'</code></pre>':'<p>Contents unavailable</p>')+'</details>'
  }).join('')
  const checks=evidence.checks.map(c=>'<li>'+e(c.name)+' · '+e(c.outcome)+
    (c.tree===s.tree?'':' · Earlier revision')+'<br><small>'+e(c.detail)+'</small></li>').join('')
  return `<section class="review"><h2>Review changes</h2>
    <p>${e(evidence.summary)}</p>${files}
    <details><summary>${icon('chevd')}Checks · ${e(s.verification)}</summary><ul>${checks}</ul></details>
    ${s.preview?.tree===s.tree && s.preview.state==='retained' && evidence.preview?.tree===s.tree && evidence.preview.state==='retained'
        ? evidence.preview.heading
          ? '<details class="result-preview"><summary>'+icon('chevd')+'Preview</summary><h3>'+e(evidence.preview.heading)+'</h3></details>'
          : '<details><summary>'+icon('chevd')+'Preview details</summary><p>'+e(evidence.preview.description)+'</p><small>Opening this preview is unavailable here.</small></details>':''}
    <p>${e(evidence.recommendation)}</p>
    <small>${view.disposable?'Acceptance is unavailable for this assignment.':'Owner acceptance pending'}</small>
  </section>`
}
function intervention(view:WorkView) {
  const d=view.decision,s=view.snapshot
  if (!d || !s.attempt || s.attempt!==d.attempt) return '<p>Review unavailable. Check the current work status.</p>'+button('observe-work','Check status')
  return `<section class="review"><h2>${e(s.events.at(-1)?.detail ?? 'Decision needed')}</h2>
    <p>${e(d.reason)}</p><ul>${d.alternatives.map(a=>'<li>'+e(a)+'</li>').join('')}</ul>
    <p>${e(d.next)}</p><small>Decisions cannot be submitted here yet. You can draft guidance below.</small></section>`
}
// Earlier evidence never carries a current preview, action or acceptance.
function priorResult(view:WorkView) {
  const s=view.snapshot, earlier=view.earlier
  if (s.instructions.length!==2) return ''
  const intent=s.instructions[0].intent
  const history=s.events.filter(x=>x.intent===intent).map(x=>'<li>'+e(x.detail)+'</li>').join('')
  const r=earlier?.intent===intent && earlier.tree===earlier.review.tree ? earlier.review : undefined
  const changes=r ? r.changes.filter(x=>earlier!.files.includes(x.file)).map(x=>
    '<details><summary>'+icon('chevd')+e(x.file)+'</summary><pre tabindex="0"><code>'+e(x.patch)+'</code></pre></details>').join('') :
    '<p>Earlier file contents unavailable</p>'
  return '<details class="review previous"><summary>'+icon('chevd')+'Earlier result · '+e(s.agent)+'</summary>'+
    (r?'<p>'+e(r.summary)+'</p>':'')+changes+'<ol>'+history+'</ol></details>'
}
export function assignmentHTML(view:WorkView,word:(w:Word)=>string) {
  const s=view.snapshot
  if (s.state==='idle' && view.disposable) {
    if (view.restored) return '<div class="opening"><p>Copy your draft to use it in a new assignment. This session cannot send.</p></div>'
    const destination=view.managed ? '<p>'+e(['Codex via managed ChatGPT',view.managed.model,view.managed.account,view.managed.plan].join(' · '))+'</p><p>Existing credits may be used.</p>' : '<p>Offline example with a fictional provider.</p>'
    return '<div class="opening">'+destination+'<p>Codex can edit files and run commands in the disposable greeting repository. The expected change is in src/main.rs.</p><p>Enter this instruction to start</p><p>'+e(view.exampleBody??'')+'</p></div>'
  }
  if (s.state==='idle') return '<div class="opening"><p>Describe the change you want to inspect.</p></div>'
  const events=s.events.at(-1)?.detail===headline(view)?s.events.slice(0,-1):s.events
  const facts=events.filter(x=>x.intent===s.instructions.at(-1)?.intent).map(x=>'<li>'+e(x.detail)+'</li>').join('')
  return `<article>
    <div class="message human"><span class="identity">${icon('conversation')}</span>
      <div><strong>You</strong><div class="prose">${e(s.objective)}</div></div></div>
    ${priorResult(view)}
    ${s.instructions[1]?'<div class="message human"><span class="identity">'+icon('conversation')+'</span><div><strong>Follow-up</strong><div class="prose">'+e(s.instructions[1].body)+'</div></div></div>':''}
    <div class="message response" data-activity="${['investigating','changed','verifying'].includes(s.state)?'started':'idle'}">
      <span class="identity">${icon('workspace')}</span>
      <div><strong>${e(s.agent)}</strong>
        <div class="activity-line work-line"><details><summary>${icon('chevd')}${e(headline(view))}</summary>
        <ol>${facts}</ol><small>${e(String(s.usage.attempts))} ${s.usage.attempts===1?'attempt':'attempts'} · ${s.usage.tokens===null?'Token count unavailable':e(String(s.usage.tokens))+' tokens'}</small></details>
        ${running(s.state)&&s.attempt?button('stop-turn',e(word('stop'))):''}</div>
        ${s.state==='blocked'?intervention(view):s.state==='review'?review(view):s.state==='uncertain'?
          '<p>Work may still be running. Check again before starting anything else.</p>'+button('observe-work','Check status'):
          s.state==='interrupted'?'<p>Earlier changes may remain. Review the activity before continuing.</p>':''}
      </div>
    </div>
  </article>`
}
