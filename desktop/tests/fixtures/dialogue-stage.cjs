'use strict'
// Build only inside the private directory created by check-voyage-dialogue.
const fs=require('node:fs'), assert=require('node:assert/strict')
const {join}=require('node:path')
const base=process.argv[2]
assert.match(base,/^\/private\/tmp\/d21-crew-[\w-]+$/)
assert.equal(fs.realpathSync(base),base)
assert.equal(fs.statSync(base).mode & 0o077,0)
const src=join(base,'stage/src')
const file=join(src,'package.json')
const pkg=JSON.parse(fs.readFileSync(file))
assert.equal(pkg.base,base)
assert.equal(pkg.profile,'test')
const j=pkg.buildPlan.journal
assert.equal(j.cli,join(base,'stage/marlotte'))
assert.equal(j.home,join(base,'home'))
assert(!j.crew && !j.pilot && !j.statusShip)
if(process.argv[3]==='yes'){
  j.nativeFixture=true
  j.home=join(base,'fixture')
  for(const dir of ['repo','test'])fs.mkdirSync(join(base,dir),{mode:0o700})
  fs.copyFileSync(join(__dirname,'../../native-owner-dialogue.cjs'),join(src,'native-owner-dialogue.cjs'),fs.constants.COPYFILE_EXCL)
}else{
  for(const dir of ['repo','test','home.crew-hosts/marlotte','home.crew-worktrees/marlotte'])
    fs.mkdirSync(join(base,dir),{mode:0o700,recursive:true})
  require('../fixture-enroll.cjs').enroll({ship:'marlotte',home:j.home,repo:join(base,'repo')})
  // Pin the same directory identities for both launches.
  j.dialogueStorage=require('../../crew-state.cjs').stage({ship:'marlotte',home:j.home,repo:join(base,'repo')})
}
const {cli}=require('./dialogue-records.cjs')(base,'review')
fs.copyFileSync(cli,j.cli)
Object.assign(j,{repo:join(base,'repo'),voyage:'review',dialogueFixture:true,
  cliHash:require('node:crypto').createHash('sha256').update(fs.readFileSync(j.cli)).digest('hex')})
delete j.state
for(const name of ['crew-state','voyage-dialogue-host','voyage-dialogue','dialogue-outbox','thread-delivery',
  'pilot-turn','pilot-review','pilot-select','pilot-change','pilot-check','pilot-example','pilot-menu','crew-supervisor'])
  fs.copyFileSync(join(__dirname,'../../'+name+'.cjs'),join(src,name+'.cjs'),fs.constants.COPYFILE_EXCL)
for(const name of ['dialogue-rehearsal','build-test'])
  fs.copyFileSync(join(__dirname,name+'.cjs'),join(src,name+'.cjs'),fs.constants.COPYFILE_EXCL)
fs.writeFileSync(file,JSON.stringify({...pkg,main:'build-test.cjs',silent:true}))
