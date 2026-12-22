'use strict'
// For the offline Node fixture only. No provider, profile, shell or repo
// access. The only executable and the empty directory are literal identities.
const fs=require('node:fs')
const profile=`(version 1)
(deny default)
(allow process-exec file-map-executable (literal (param "NODE")))
(allow file-read* (literal (param "NODE")) (literal (param "EMPTY"))
  (literal "/") (literal "/dev/null") (literal "/dev/urandom")
  (literal "/System/Library/OpenSSL/openssl.cnf"))
(allow sysctl-read)
(allow process-info* (target self))`
function identity(cwd) {
  const st=fs.lstatSync(cwd,{bigint:true})
  if(process.platform!=='darwin' || !/^\/private\/tmp\/d21-crew-[\w-]+\//.test(cwd) ||
    !st.isDirectory() || st.uid!==BigInt(process.getuid()) || (st.mode&0o077n) ||
    fs.realpathSync.native(cwd)!==cwd || fs.readdirSync(cwd).length)
    throw Error('Offline worker requires an empty private directory')
  return String(st.dev)+'/'+String(st.ino)
}
// Run these macOS tests with standalone Node 24.21.0. Homebrew Node
// requires additional libraries outside the profile. Never widen it.
function isolated(cwd) {
  const node=fs.realpathSync.native(process.execPath)
  const original=identity(cwd)
  function current(){
    try { return identity(cwd)===original } catch { return false }
  }
  return {current,binary:'/usr/bin/sandbox-exec',
    argv:['-D','NODE='+node,'-D','EMPTY='+cwd,'-p',profile,node,'--no-addons','--no-global-search-paths'],
    options:{cwd,env:{},stdio:['pipe','pipe','pipe','pipe']}}
}
module.exports={isolated}
