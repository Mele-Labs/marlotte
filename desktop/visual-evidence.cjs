'use strict'
// Read-only review stage. The host chooses one private archive at packaging.
// Journal entries can match enrolled media, never introduce a new file.
const fs=require('node:fs')
const {join,basename}=require('node:path')
const {createHash}=require('node:crypto')
const sha=b=>createHash('sha256').update(b).digest('hex')
function need(ok){if(!ok)throw Error('Visual evidence unavailable')}
function rootId(root){
  const st=fs.lstatSync(root,{bigint:true})
  need(st.isDirectory() && st.uid===BigInt(process.getuid()) && !(st.mode&0o077n) &&
    fs.realpathSync.native(root)===root && basename(root)==='Visual-evidence')
  return st.dev+':'+st.ino
}
function bytes(path,limit){
  const fd=fs.openSync(path,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
  try{
    const s=fs.fstatSync(fd)
    need(s.isFile()&&s.nlink===1&&s.uid===process.getuid()&&!(s.mode&0o077)&&s.size>0&&s.size<=limit)
    const b=Buffer.alloc(s.size)
    need(fs.readSync(fd,b,0,b.length,0)===b.length && fs.fstatSync(fd).size===s.size)
    return b
  }finally{fs.closeSync(fd)}
}
function enroll(root){
  const identity=rootId(root), catalog=JSON.parse(bytes(join(root,'verified.json'),512*1024))
  const rows=[]
  for(const g of catalog)for(const item of g.items){
    need(typeof item.title==='string' && /^[A-Za-z0-9 -]{1,96}$/.test(item.title) &&
      Number.isSafeInteger(item.seq) && item.seq>=0)
    for(const kind of ['video','image']){
      const ref=item[kind]
      if(!ref)continue
      const ext=kind==='image'?'png':'mp4'
      const name=item.seq+'-'+item.title.replaceAll(' ','-')+'-'+ref.sha256.slice(0,12)+'.'+ext
      need(/^[a-f0-9]{64}$/.test(ref.sha256)&&ref.kind==='file'&&ref.id===join(root,name))
      rows.push({voyage:g.voyage,entry:g.entry,key:g.key,journal:g.journal,seq:item.seq,title:item.title,
        kind,name,hash:ref.sha256,ticket:sha(JSON.stringify([g.voyage,g.entry,name,ref.sha256]))})
    }
  }
  need(rows.length<=256 && new Set(rows.map(x=>x.ticket)).size===rows.length)
  return {identity,rows}
}
function list(cfg,voyage,entries){
  const result=[]
  for(const row of cfg.visuals.rows){
    if(row.voyage!==voyage)continue
    const event=entries.find(x=>x.id===row.entry && x.seq===row.journal && x.voyage===voyage &&
      x.kind==='handoff' && x.key===row.key && x.caller==='agent:first-mate-codex')
    if(!event?.refs?.some(r=>r.kind==='file'&&r.sha256===row.hash&&r.id===join(cfg.repo,row.name)))continue
    const {ticket,title,seq,journal,kind}=row
    result.push({ticket,title,seq,journal,kind})
  }
  return result.sort((a,b)=>b.seq-a.seq)
}
function load(cfg,view,ticket){
  try{
    need(view?.state==='ready' && !view.partial && !view.lost &&
      view.visuals?.some(v=>v.ticket===ticket))
    const row=cfg.visuals.rows.find(r=>r.ticket===ticket && r.voyage===view.voyage.slug)
    need(row && rootId(cfg.repo)===cfg.visuals.identity && basename(row.name)===row.name)
    const b=bytes(join(cfg.repo,row.name),16*1024*1024)
    need(sha(b)===row.hash && rootId(cfg.repo)===cfg.visuals.identity)
    const image=row.kind==='image'
    need(image?b.subarray(0,8).toString('hex')==='89504e470d0a1a0a':b.toString('ascii',4,8)==='ftyp')
    return 'data:'+(image?'image/png':'video/mp4')+';base64,'+b.toString('base64')
  }catch{return null}
}
module.exports={enroll,list,load}
