'use strict'
const fs = require('node:fs')
const { join } = require('node:path')
module.exports = function records(root,voyage) {
    // The actual journal port over a disposable CLI. It answers only the three
    // pinned observer reads, from files under this fixture root, as in tests/journal.cjs.
    const at = '2026-12-22T18:00:00Z'
    const reads = join(root,'journal')
    fs.mkdirSync(reads,{mode:0o700})
    const recorded = (seq,kind,body) => ({id:'ve_'+seq,seq,voyage,kind,body,level:'recorded',trust:'asserted',
      caller:'agent:first-mate',occurred_at:at,recorded_at:at,key:'electron-dialogue-'+seq})
    const planned = [
      {id:'api',title:'Update the message API',status:'done'},
      {id:'review',title:'Review the API before merging',status:'running'},
      {id:'restart',title:'Rerun the desktop restart test',status:'queued'},
    ]
    const entries = [
      recorded(10,'voyage',{title:'Review the desktop change',status:'open',scope:'mission:development'}),
      recorded(11,'plan',{revision:1,steps:planned}),
      recorded(12,'assignment',{step:'review',holder:{role:'engineer'}}),
    ]
    const listed = {voyage,scope:'mission:development',title:'Review the desktop change',status:'open',level:'recorded',
      entries:entries.length,through:12,last_recorded_at:at,started:true}
    const replies = {
      'voyage.list':[1,{voyages:[listed]}],
      'voyage.brief':[1,{voyage:listed,plan:{entry:'ve_11',revision:1,steps:planned},
        assignments:[{entry:'ve_12',step:'review',holder:{role:'engineer'},level:'recorded',last_kind:'assignment',last_recorded_at:at}],
        decisions:[],handbacks:[],omitted:{steps:0,assignments:0,decisions:0,handbacks:0}}],
      'voyage.entries':[2,{entries}],
    }
    function writeJournal() {
      for (const [op,[v,result]] of Object.entries(replies))
        fs.writeFileSync(join(reads,op+'.json'),JSON.stringify({ok:true,result,
        receipt:{id:'r-'+op,op,v,caller:{kind:'app',id:'observer',via:'socket',uid:process.getuid()},at,outcome:'ok'}}),{mode:0o600})
    }
    writeJournal()
    // argv is --json --caller app:observer call <op> --op-version <v> --input <json>.
    // Any other operation fails, and nothing here can start or reach an Engine.
    const cli = join(reads,'marlotte')
    fs.writeFileSync(cli,'#!/bin/sh\ncase "$5" in\n  voyage.list|voyage.brief|voyage.entries) exec /bin/cat '+
      JSON.stringify(reads)+'/"$5".json ;;\nesac\nexit 1\n',{mode:0o700})
    return {cli,planned,entries,recorded,listed,replies,writeJournal}
}
