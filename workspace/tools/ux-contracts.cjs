// Run directly with Node 24 against source, or with a compiled workspace directory during packaging.
const fs = require('node:fs')
const path = require('node:path')
const start = performance.now()
// First, and on source either way: a name that nothing defines fails here and not in a test an hour later.
const lost = require('./undefined-names.cjs').undefinedNames()
if (lost.failed || lost.names.length) {
  console.error(lost.failed ? 'Undefined names: could not check. ' + lost.failed : lost.names.join('\n'))
  process.exitCode = 1
}
const compiled = process.argv[2]
const root = path.resolve(__dirname, '..')
if (!compiled) require('node:module').registerHooks({
  resolve(id, context, next) {
    return next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context)
  },
})
const component = name => require(path.resolve(compiled || root, 'components', name + (compiled ? '.js' : '.ts')))
const { homeHTML, journalHTML, needsYouShortcut, waitingIn, journalWaiting } = component('journal')
const { homeCrew } = component('home-crew')
let total = 0
function rule(id, pass, fix, file = 'components/journal.ts') {
  total++
  if (!pass) {
    console.error('UX-' + id + ' workspace/' + file + ' — ' + fix)
    process.exitCode = 1
  }
}
const at = '2026-12-21T12:00:00Z'
const by = { at, level:'recorded', by:'first-mate', agent:true }
const voyage = {slug:'sample',title:'Message delivery',status:'open',recorded:at}
const step = { ...by, id:'wake', title:'Resume after restart', status:'held', role:'engineer', outcome:'Requires restart test' }
const steps = [step,...Array.from({length:27},(_,i)=>({...by,id:'s'+i,title:'Example '+i,status:'done'}))]
const decision = {...by,entry:'ve_7',seq:7,question:'Ship this change?',options:['Yes','No'],waiting:'owner'}
const v = {state:'ready',read:at,voyage,revision:1,steps,decisions:[decision],decided:[],omitted:32,reconciled:true,partial:false,voyages:[voyage]}
const a = {...by,entry:'ve_2',step:'wake',holder:{role:'engineer'},checks:[]}
const active = {...v,steps:[{...step,status:'running',assignment:a},...steps.slice(1)]}
const handback = {...by,seq:3,entry:'ve_3',outcome:'Ready for review',claims:[],commits:[],refs:[]}
const returned = {...v,decisions:[],steps:[{...step,assignment:{...a,handback}},...steps.slice(1)]}
const writable = {...v,sitting:{}}
for (const [name,view] of Object.entries({readonly:v,handback:returned,partial:{...writable,partial:true},crew:{...writable,decisions:[{...decision,waiting:'engineer'}]}})) {
  const html = homeHTML(view)+homeHTML(view,undefined,!!view.sitting,true)+journalHTML(view)
  rule('REQUEST-'+name,!/\bNeeds you\b|\bWaiting on you\b|data-home-needs|[0-9] needs? you/.test(html) && !journalWaiting(view),'Reserve Needs you and Waiting on you for an available owner action.')
}
rule('ACTION',homeHTML(writable).includes('data-home-needs') && needsYouShortcut(writable).open==='sitting' && waitingIn(writable)[0].entry===decision.entry,'Open the exact owner question with ⌘⇧D.')
const html = homeHTML(v)+journalHTML(v)
rule('PAUSE', [step.title,step.outcome,'Engineer'].every(s=>homeHTML(v).includes(s)) && !/\d+ on hold|Last known ·|No step marked/.test(html),'Show the paused task, assignee and recorded reason.')
rule('DUTY',homeCrew(active).includes('data-duty="assigned"') && homeHTML(active).includes(step.title),'Show current assignments.','components/home-crew.ts')
for(const view of [v,returned,{...active,lost:true},{...active,partial:true},{...active,reconciled:false}])
  rule('MOTION',!homeCrew(view).includes('data-duty="assigned"'),'Never animate stale, paused or submitted assignments.','components/home-crew.ts')
const shared = {...v,steps:[{...step,requires:['review']},{...step,id:'b',role:'first-mate',requires:['review']},{id:'review',status:'waiting',title:'Peer review'}]}
rule('PREREQUISITE',homeCrew(shared).includes('Peer review') && !homeCrew({...shared,partial:true}).includes('Peer review'),'Show a common prerequisite only with complete evidence.','components/home-crew.ts')
const focus = homeHTML(returned,undefined,false,true)
rule('SHIP',focus.includes('data-life="voyage"') && !focus.includes('data-wait="held"') && !focus.includes('data-home-tally') && !focus.includes('Ready for review') && focus.includes('View submission'),'Leave plan detail on the Voyage and paused tasks with crew.')
const { deckFacts } = component('deck')
const facts = deckFacts(shared,{kind:'Crew',step:'wake',role:'engineer'})
rule('INSPECT',facts.some(([k,v])=>k==='Prerequisites' && v.includes('Peer review')) && facts.some(([k,v])=>k==='Status' && v==='On hold'),'Identify the exact paused task and name its prerequisite.','components/deck.ts')
const submitted = deckFacts(returned,{kind:'Evidence',step:'wake'})
rule('INSPECT-DETAIL',submitted.some(([k,v])=>k==='Handback' && v.includes('ve_3')) && !JSON.stringify(submitted).includes(handback.outcome),'Show the handback identity without copying private contents.','components/deck.ts')
const host = fs.readFileSync(path.join(root,'browser/development.ts'),'utf8')
const css = fs.readFileSync(path.join(root,'design/theme.css'),'utf8')
rule('DECK',!/(Holder recorded|Check crew connections|Past Voyages)/.test(homeHTML(v)+homeCrew(v)) && host.includes('moduleActions(root') && !host.includes("'Below Deck',detail") && !/home\.append\([^)]*(?:library\.el|crewStatus)/.test(host),'Keep diagnostics and archive outside Home.','browser/development.ts')
rule('HOME',host.includes('notes.hidden = true') && host.includes('pageDrafts(root'),'Keep legacy drafts out of Home and preserve the Pages destination.','browser/development.ts')
rule('RAIL',host.includes("ev.code === 'Backslash'") && css.includes('[data-rail-collapsed]'),'Support ⌘\\ on wide and narrow layouts.','browser/development.ts')
if(!process.exitCode) console.log('UX contracts: '+total+' passed in '+Math.round(performance.now()-start)+' ms')
