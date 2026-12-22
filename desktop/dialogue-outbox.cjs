'use strict'

// One unresolved owner draft per work revision and assignment. Never mix it
// with the role outbox, which can be recovered by a successor. Main only.
const fs = require('node:fs')
const { join } = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { verify } = require('./crew-state.cjs')
const { syncFolder } = require('./private-files.cjs')
const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants
const need = ok => { if (!ok) throw Error('Unresolved Voyage message') }
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const valid = body => typeof body === 'string' && body.trim() && body.isWellFormed() &&
  !body.includes('\0') && Buffer.byteLength(body) <= 4096

function dialogueOutbox(config, {ship,voyage,peer,binding,epoch,workKey,roleHistory=false}) {
  const cfg = Object.freeze({...config})
  need(cfg.ship === ship)
  verify(cfg)
  // Local UI conversation numbers change across restarts. Only durable
  // Engine identities and the work revision determine the recovery scope.
  // Sharing committed history never shares pending drafts. Isolate the
  // opt-in pilot from existing assignment-only threads and their outboxes.
  need(typeof roleHistory === 'boolean')
  const threadScope = digest([ship,voyage,peer,workKey])
  const scope = roleHistory ? digest(['role-v1',threadScope,binding,epoch]) :
    digest([ship,voyage,peer,binding,epoch,workKey])
  const openKey = roleHistory ? 'owner-role-v1-' + threadScope : 'owner-open-v1-' + scope
  const slot = join(cfg.hostDir,'owner-message-v1-' + scope)
  const path = key => join(slot,key)
  function load(thread) {
    verify(cfg)
    let info
    try { info = fs.lstatSync(slot) }
    catch (e) { if (e.code === 'ENOENT') return; throw e }
    need(info.isDirectory() && info.uid === process.getuid() && (info.mode & 0o7777) === 0o700)
    const names = fs.readdirSync(slot)
    if (!names.length) return
    need(names.length === 1)
    const key = names[0]
    need(/^draft-[0-9a-f-]{36}$/.test(key))
    const fd = fs.openSync(path(key), O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
    try {
      const st = fs.fstatSync(fd)
      need(st.isFile() && st.nlink === 1 && st.uid === process.getuid() &&
        (st.mode & 0o7777) === 0o600 && st.size > 0 && st.size < 32768)
      const bytes = Buffer.alloc(st.size)
      need(fs.readSync(fd,bytes) === bytes.length)
      const row = JSON.parse(bytes.toString('utf8'))
      need(valid(row.body) && row.hash === digest([scope,thread,key,row.body]))
      verify(cfg)
      return {key,body:row.body}
    } finally { fs.closeSync(fd) }
  }
  function reserve(thread,body) {
    need(valid(body) && !load(thread))
    const key = 'draft-' + randomUUID()
    // Publish a complete, nonempty directory. POSIX rename cannot replace
    // another writer's nonempty directory. An interrupted staging directory
    // was never authorized for dispatch.
    const staging = fs.mkdtempSync(join(cfg.hostDir,'draft-stage-'))
    const file = join(staging,key)
    try {
      const fd = fs.openSync(file,'wx',0o600)
      try {
        fs.writeFileSync(fd,JSON.stringify({body,hash:digest([scope,thread,key,body])}))
        fs.fsyncSync(fd)
      } finally { fs.closeSync(fd) }
      syncFolder(staging)
      verify(cfg)
      fs.renameSync(staging,slot)
    } catch (err) {
      try { fs.unlinkSync(file); fs.rmdirSync(staging) } catch {}
      throw err
    }
    syncFolder(cfg.hostDir)
    need(load(thread)?.key === key)
    return {key,body}
  }
  function settle(thread,{key,body}) {
    const row = load(thread)
    need(row?.key === key && row.body === body)
    fs.unlinkSync(path(key))
    syncFolder(slot)
    verify(cfg)
  }
  return Object.freeze({openKey,load,reserve,settle})
}

module.exports = { dialogueOutbox }
