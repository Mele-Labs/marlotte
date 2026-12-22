'use strict'
// Main only. Stage one owner-selected JS file into a fresh private candidate.
// Not wired to launch, IPC, a provider, or merge. Trusted main owns both
// prompts, the exclusive workspace lease, paths and the fixed verifier.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const need = ok => { if (!ok) throw Error('Pilot change unavailable') }
const valid = text => typeof text === 'string' && text.isWellFormed() && text.trim() &&
  Buffer.byteLength(text) <= 16384 && !/[\p{Cf}\p{Zl}\p{Zp}\u0000-\u0009\u000b-\u001f\u007f-\u009f\ufffd]/u.test(text)
function directory(dir) {
  const st = fs.lstatSync(dir)
  need(st.isDirectory() && st.uid === process.getuid() && fs.realpathSync(dir) === dir)
  return [st.dev,st.ino].join(':')
}
// A path prefix misses aliases on case-insensitive volumes.
function outside(dir, other) {
  for (let here = dir; ; here = path.dirname(here)) {
    const {dev,ino} = fs.statSync(here)
    if ([dev,ino].join(':') === other) return false
    if (here === path.dirname(here)) return true
  }
}
function read(file) {
  const fd = fs.openSync(file,fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  try {
    const st = fs.fstatSync(fd,{bigint:true})
    need(st.isFile() && st.nlink === 1n && st.uid === BigInt(process.getuid()) && st.size <= 16384n)
    const b = Buffer.alloc(16385)
    const count = fs.readSync(fd,b,0,b.length,0)
    need(BigInt(count) === st.size && fs.fstatSync(fd,{bigint:true}).ctimeNs === st.ctimeNs)
    const text = new TextDecoder('utf8',{fatal:true,ignoreBOM:true}).decode(b.subarray(0,count))
    need(valid(text))
    return {text, stamp:[st.dev,st.ino,st.ctimeNs,digest(text)].join(':')}
  } finally { fs.closeSync(fd) }
}
function select({root, relative, stage, current, prompt, checkJavaScript}) {
  need(typeof relative === 'string' && relative.length <= 160 &&
    /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.cjs$/.test(relative))
  const file = path.join(root,relative)
  const base = directory(root), slot = directory(stage)
  // The pilot verifier parses CommonJS. Never imply ESM or package-aware verification.
  const guard = () => {
    need(current() === true && directory(root) === base && directory(stage) === slot &&
      outside(stage,base) && outside(root,slot) &&
      !(fs.lstatSync(stage).mode & 0o077) && fs.realpathSync(file) === file)
  }
  guard()
  need(fs.readdirSync(stage).length === 0)
  const original = read(file)
  const before = digest(original.text)
  const unchanged = () => {
    guard()
    need(read(file).stamp === original.stamp)
  }
  let used = false
  return Object.freeze({
    // Text only. Proposal never supplies a path, executable or approval.
    source: Object.freeze({relative, before, text:original.text}),
    async propose(text) {
      need(!used)
      used = true
      need(valid(text) && text !== original.text)
      const after = digest(text)
      const details = {relative,before,after}
      unchanged()
      const answer = await prompt(Object.freeze({...details,kind:'stage',oldText:original.text,newText:text}))
      if (answer !== 'allow-once') return {status:'denied'}
      unchanged()
      need(!fs.readdirSync(stage).length)
      const candidate = path.join(stage,path.basename(relative))
      // Exclusive create, no replacement of the user's checkout or an existing candidate.
      fs.writeFileSync(candidate,text,{flag:'wx',mode:0o600,flush:true})
      const saved = read(candidate)
      need(saved.text === text)
      const ready = () => {
        unchanged()
        need(fs.readdirSync(stage).length === 1 && read(candidate).stamp === saved.stamp)
      }
      ready()
      const confirm = await prompt(Object.freeze({...details,kind:'syntax',text}))
      ready()
      if (confirm !== 'allow-once') return {...details,status:'staged',check:'not-run'}
      const result = await checkJavaScript(Buffer.from(saved.text))
      ready()
      need(result?.sha256 === after && ['passed','failed','unavailable'].includes(result.status))
      return {...details,status:'staged',check:result.status}
    }
  })
}
module.exports = { select }
