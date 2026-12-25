'use strict'
// Explicit lab only. A pristine read-only tree, signed local binary, fixed
// arguments and a separate synthetic custody store. Never use a real login.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join, dirname } = require('node:path')
const { homedir } = require('node:os')
const { spawnSync, execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { bootstrapCustody, reopenCustody } = require('../agent-custody.cjs')
const { createAgentConnection } = require('../agent-connection.cjs')
const { matchesImage } = require('../agent-accounts.cjs')
const { attendedAccounts } = require('../agent-transport.cjs')
const { readiness } = require('../agent-readiness.cjs')

const digest = 'd316f1795018b33bfe2eac19fc06fce658b99e8ac23a5615faae97c934c6d6a4'
const sha = data => createHash('sha256').update(data).digest('hex')
const policy = fs.readFileSync(join(__dirname,'fakes/provider-offline.sb'),'utf8')
const sandbox = '/usr/bin/sandbox-exec'
function lab(t) {
  const base = fs.mkdtempSync('/private/tmp/marlotte-status-')
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}))
  function dir(name) {
    const path = join(base,name)
    fs.mkdirSync(path,{mode:0o700})
    return path
  }
  const root = dir('empty')
  const home = dir('empty/home'), config = dir('empty/config'), work = dir('empty/work')
  const args = exe => ['-D','EXE='+exe,'-D','WORK='+root,'-p',policy,exe]
  const env = { HOME:home, CLAUDE_CONFIG_DIR:config, TMPDIR:work, LANG:'en_US.UTF-8', PATH:'/usr/bin:/bin' }
  return {base,dir,home,config,work,args,env}
}
test('sandbox denies an adjacent file, writes, loopback bind, outbound connection and child creation',
  {skip:process.platform!=='darwin'}, async t=>{
    const {base,work,args,env} = lab(t)
    const probe = join(base,'probe'), visible=join(work,'sample'), other=join(base,'sibling')
    fs.writeFileSync(visible,'ok')
    fs.writeFileSync(other,'out of scope')
    execFileSync('/usr/bin/clang',['-Wall','-Werror',join(__dirname,'fakes/provider-denials.c'),'-o',probe],
      {env,cwd:work,timeout:30000})
    const net=require('node:net')
    const {once}=require('node:events')
    const listener=net.createServer(socket=>socket.destroy())
    t.after(()=>listener.close())
    listener.listen(0,'127.0.0.1')
    await once(listener,'listening')
    const {port}=listener.address()
    const control=net.connect(port,'127.0.0.1')
    await once(control,'connect')
    control.destroy()
    const result=spawnSync(sandbox,[...args(probe),visible,other,join(work,'write'),String(port)],{env,cwd:work,timeout:3000})
    assert.equal(result.status,0)
    assert.equal(result.stderr.length,0)
    assert.equal(fs.existsSync(join(work,'write')),false)
  })
test('pinned CLI returns only signed-out through the account transport twice',
  {skip:process.env.MARLOTTE_EMPTY_PROFILE_TEST!=='1'&&'not run: needs the pinned Claude CLI; set MARLOTTE_EMPTY_PROFILE_TEST=1 to run it',timeout:18000}, async t=>{
    const {base,dir,work,home,config,args,env}=lab(t)
    const exe=fs.realpathSync.native(join(homedir(),'.local/share/claude/versions/2.1.351'))
    const bundle=dirname(dirname(dirname(exe)))
    assert.equal(exe,join(bundle,'Contents/MacOS/claude'))
    assert.ok(bundle.endsWith('/claude.app'))
    const verify=()=>{
      assert.ok(matchesImage({path:exe,digest}))
      execFileSync('/usr/bin/codesign',['--verify','--strict','--deep',bundle],{stdio:'ignore',timeout:4000})
      for(const d of [home,work,config]) assert.equal(fs.readdirSync(d).length,0)
    }
    verify()
    const help=spawnSync(sandbox,[...args(exe),'--help'],{cwd:work,env,timeout:4000,maxBuffer:65536})
    assert.equal(help.status,0)
    assert.equal(help.stderr.length,0)
    const words=help.stdout.toString().split(/\s+/)
    for(const flag of ['--strict-mcp-config','--tools','--no-session-persistence','--safe-mode','--restricted'])
      assert.ok(words.includes(flag))
    // Parse only. No task, input, account, or provider request. The
    // negative control checks that --help did not skip option parsing.
    const {argv}=require('../text-connector.cjs').proposalSpec({cwd:work})
    const parse=flags=>spawnSync(sandbox,[...args(exe),...flags,'--help'],{
      cwd:work,env,timeout:4000,maxBuffer:65536,stdio:['ignore','pipe','pipe']})
    const negative=parse(argv.map(flag=>flag==='default'?'invalid-mode':flag))
    assert.equal(negative.status,1)
    assert.match(negative.stderr.toString(),/--permission-mode.*invalid-mode/)
    const positive=parse(argv)
    assert.equal(positive.status,0)
    assert.equal(positive.stderr.length,0)
    assert.match(positive.stdout.toString(),/--tools\s+<tools/)
    verify()
    // A pinned test shim lets the existing adapter own argv, process group,
    // timeout, stdout validation and receipt drain. No production launch plan.
    const quote=s=>"'"+s.replaceAll("'","'\\''")+"'"
    const script=['#!/bin/sh','set -eu',
      '[ "$#" = 3 ] && [ "$1" = auth ] && [ "$2" = status ] && [ "$3" = --json ] || exit 64',
      'exec '+[sandbox,...args(exe)].map(quote).join(' ')+' "$@"',''].join('\n')
    const image={path:join(base,'status'),digest:sha(script)}
    fs.writeFileSync(image.path,script,{flag:'wx',mode:0o700})
    const location=join(dir('state'),'probes'),anchor=join(dir('host'),'anchor')
    const pin=bootstrapCustody(location,anchor)
    const profile={home,work,config,identity:sha('empty'),tenantDigest:sha('none'),imageDigest:image.digest}
    for(let i=0;i<2;i++){
      verify()
      const custody=reopenCustody(location,anchor,pin.digest)
      const entry=attendedAccounts({claude:profile},custody).open('claude',image)
      const connection=createAgentConnection(entry)
      const result=await connection.check()
      assert.equal(result.status,'signed-out')
      assert.deepEqual(Object.keys(result).sort(),['expiresAt','provider','status'])
      assert.ok(readiness(result).every(item=>!item.ready))
      assert.equal(connection.disconnect().status,'disconnected')
      assert.deepEqual(reopenCustody(location,anchor,pin.digest),custody)
    }
    verify()
  })
