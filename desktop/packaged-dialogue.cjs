'use strict'
// One enrolled role, fixed by trusted packaging. No launcher, claim or grant.
const {createHash}=require('node:crypto')
const {EventEmitter}=require('node:events')
const {join}=require('node:path')
const {verify}=require('./crew-state.cjs')
const need=ok=>{if(!ok)throw Error('Messaging unavailable')}
function inspect(pkg,pins,root){
  const j=pkg.buildPlan.journal
  need(pkg.dialogueBundle===1 && pkg.statusBundle===undefined && pkg.main==='main.cjs' &&
    pkg.slot==='real' && pkg.profile==='test' && pkg.silent===false &&
    root===join(pkg.base,'real','Marlotte Development.app','Contents','Resources') &&
    Object.keys(j).sort().join(' ')==='cli cliHash home repo statusShip voyage' &&
    j.cli===join(pkg.base,'real','marlotte') && j.voyage && j.repo && j.statusShip)
  need(pins && Object.keys(pins).sort().join(' ')==='bridgeDigest journalDigest role storage' &&
    ['engineer','first-mate'].includes(pins.role) &&
    /^[a-f0-9]{64}$/.test(pins.bridgeDigest) &&
    pins.journalDigest===createHash('sha256').update(JSON.stringify(j)).digest('hex'))
  const storage=Object.freeze({...pins.storage,home:j.home,repo:j.repo,ship:j.statusShip})
  verify(storage)
  return storage
}
function open(pkg,pins){
  need(process.type==='browser' && __dirname===join(process.resourcesPath,'app.asar'))
  const storage=inspect(pkg,pins,process.resourcesPath)
  const {role:name}=pins
  const {voyage}=pkg.buildPlan.journal
  const host=require('./crew-startup.cjs').takeDialogue(pins.bridgeDigest)
  let active=true,transport
  const focus=new EventEmitter()
  return Object.freeze({
    storage,focus,
    async target(scope,journal){
      need(scope===storage && active && !transport)
      const target=await require('./native-owner-dialogue.cjs').prepare({
        host,journal,storage,voyage,name,conversation:1,current:()=>active
      })
      transport=target.transport
      return Object.freeze({...target,enrolled:true})
    },
    subscribe(hint,status){
      const stop=transport.subscribe(hint,status)
      return ()=>{active=false;stop()}
    }
  })
}
module.exports={open,inspect}
