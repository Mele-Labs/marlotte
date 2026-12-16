const { sha } = require('./components.cjs')
function board(image, width, height, pins, title, libraryHash, ship = 'Marlotte') {
  const data = JSON.stringify({
    pins,
    title,
    width,
    height,
    ship,
    hash: sha(image),
    libraryHash,
  }).replaceAll('<', '\\u003c')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>UX Lab · Specimen review</title>
<style>
*{box-sizing:border-box}body{overflow-wrap:anywhere;margin:0;background:#f5f4ef;color:#192d32;font:14px/1.45 -apple-system,BlinkMacSystemFont,Arial,sans-serif}
header{background:#10252b;color:#ecf5ee;padding:17px 3.4%;display:flex;align-items:center;gap:13px}header strong{font-size:17px}
header span{border-left:1px solid #496064;padding-left:14px;color:#bfceca}header small{margin-left:auto;color:#b7dfcd}
main{max-width:1900px;margin:auto;padding:2.4% 3.4%}h1{font:normal clamp(26px,2.5vw,42px)/1.15 Georgia,serif;margin:0 0 8px}
p{margin:0}#subtitle,footer{color:#576467}button,a{font:inherit;color:inherit}button{cursor:pointer}
nav{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:22px 0;border-block:1px solid #d3d8d2;padding:10px 0}
nav button,#open{border:1px solid transparent;background:none;border-radius:6px;padding:7px 11px}
nav button[aria-pressed=true]{background:#173e40;color:white}#open{margin-left:auto;border-color:#aab6b0}
nav button:hover,#open:hover{border-color:#457274}button:focus-visible{outline:3px solid #3180cb;outline-offset:3px}
#layout{position:relative;display:grid;grid-template-columns: minmax(193px,1fr) minmax(0,3.85fr) minmax(193px,1fr);gap:4%;align-items:start}
aside{display:grid;gap:17px}figure{margin:0;min-width:0;position:sticky;top:20px;align-self:start}
#frame{position:relative;box-shadow:0 8px 25px #15261e21;isolation:isolate}
img{display:block;width:100%}figcaption{display:flex;justify-content:space-between;gap:10px;padding:12px 0;color:#586867;font-size:12px}
.card{position:relative;z-index:2;display:block;text-align:left;background:#fffefa;border:1px solid #d6dbd4;border-radius:9px;padding:14px;width:100%;overflow-wrap:anywhere}
.card:hover,.card.active{border-color:var(--tone);box-shadow:0 4px 13px #172b2710}
.card strong{font-size:15px;display:block;line-height:1.25;margin:9px 0 5px}.card small{display:block;color:#5b6765;margin-top:10px}
.card p{font-size:13px;color:#3d504e}.kind{font-weight:600;font-size:12px;color:var(--tone)}
.marker{position:absolute;border:2px solid var(--tone);background:transparent;border-radius:4px;padding:0;box-shadow:0 0 0 1px #ffffffa6}
.marker.active,.marker:hover{background:#fff3;z-index:4;outline:2px solid white}
.num{display:inline-grid;place-items:center;width:23px;height:23px;border-radius:50%;background:var(--tone);color:white;font:bold 12px -apple-system,Arial;margin-right:7px}
.marker .num{position:absolute;left:0;top:0;transform:translate(-40%,-60%);box-shadow:0 0 0 1.5px white}
.marker.right .num{left:100%;transform:translate(-65%,-60%)}
.issue{--tone:#ac3e32}.gap{--tone:#90570e}.review{--tone:#925e12}.candidate{--tone:#385e88}.mapped{--tone:#196c5b}
svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;overflow:visible}
path{stroke:var(--tone);stroke-width:1.4;fill:none;opacity:.62}path.active{opacity:1;stroke-width:2}
footer{border-top:1px solid #d3d8d2;margin-top:24px;padding:16px 0;font-size:13px;overflow-wrap:anywhere}
#pager{margin-left:6px}#pager:disabled{display:none}dialog{max-width:96vw;max-height:96vh;padding:10px;border:0;border-radius:8px}
dialog::backdrop{background:#092231de}dialog img{width:auto;max-width:none}dialog button{position:sticky;left:0;top:0;padding:7px 12px}
@media(max-width:920px){#layout{grid-template-columns:1fr 1fr;gap:18px}figure{position:relative;grid-column:1/-1;grid-row:1;top:auto}svg{display:none}main{padding-top:24px}}
@media(max-width:540px){#layout{display:flex;flex-direction:column}figure{order:-1;width:100%}aside{width:100%;min-width:0}header span{display:none}.card{padding:12px}}
</style>
<header><strong id="brand"></strong><span>UX Lab</span><small>Offline review</small></header>
<main><h1 id="title"></h1><p id="subtitle"></p>
<nav aria-label="Annotations"><button data-filter="all" aria-pressed="true">All</button><button data-filter="issues">Findings</button><button data-filter="components">Components</button><button data-filter="none">Clean view</button><button id="pager">Next six</button><button id="open">Original size ↗</button></nav>
<div id="layout"><aside id="left"></aside><figure><div id="frame"><img id="shot" src="data:image/png;base64,${image.toString('base64')}" alt="Captured interface under review"></div><figcaption><span id="size"></span><span id="range" role="status"></span></figcaption></figure><aside id="right"></aside><svg aria-hidden="true"></svg></div>
<footer>Component candidates need source verification. A missing catalogue ID may still have a primitive specification. This board cannot approve a surface.<details><summary>Evidence identity</summary><p id="hash"></p></details></footer></main>
<dialog><button>Close</button></dialog>
<script>
const {pins,title,width,height,ship,hash,libraryHash}=${data}
const $=s=>document.querySelector(s)
const labels={gap:'Unmapped',issue:'Finding',review:'Review',mapped:'Catalogue ID',candidate:'Candidate'}
const make=(tag,parent,cls,text)=>{const el=document.createElement(tag);el.className=cls;el.textContent=text;parent.append(el);return el}
$('#brand').textContent='◈  '+ship
$('#title').textContent=title
$('#subtitle').textContent=pins.length+' annotations · '+pins.filter(p=>p.kind==='gap').length+' unmapped · Select a note to locate it on the capture.'
$('#size').textContent=width+' × '+height+' px'
$('#hash').textContent='PNG SHA-256 '+hash+' · Library SHA-256 '+libraryHash
let filter='all',offset=0,pairs=[]
function lines(){
  const root=$('#layout').getBoundingClientRect()
  for(const {side,card,marker,line} of pairs) {
    const c=card.getBoundingClientRect(), m=marker.querySelector('span').getBoundingClientRect()
    const x=(side==='left'?c.right:c.left)-root.x,y=c.y-root.y+25,tx=m.x-root.x+11,ty=m.y-root.y+11
    const elbow=x+(side==='left'?1:-1)*root.width*.021
    line.setAttribute('d','M'+x+' '+y+' H'+elbow+' V'+ty+' H'+(tx+(side==='left'?-12:12)))
  }
}
function render(){
  const list=pins.map((p,i)=>({...p,i})).filter(p=>filter==='all'||(filter==='issues'&&['issue','gap','review'].includes(p.kind))||(filter==='components'&&['candidate','mapped','gap'].includes(p.kind)))
  $('#pager').disabled=list.length<=6
  $('#pager').textContent=offset+6>=list.length?'First six':'Next six'
  $('#range').textContent=list.length?(offset+1)+'–'+Math.min(offset+6,list.length)+' of '+list.length:filter==='none'?'Original capture':'No matching annotations'
  for(const s of ['#left','#right','svg'])$(s).replaceChildren()
  document.querySelectorAll('.marker').forEach(el=>el.remove())
  pairs=[]
  const visible=list.slice(offset,offset+6)
  for(const p of visible.sort((a,b)=>a.rect[1]-b.rect[1])){
    const [x,y,w,h]=p.rect
    const side=$('#left').childElementCount>=3?'right':$('#right').childElementCount>=3?'left':(x+w/2<width*.35?'left':'right')
    const card=make('button',$('#'+side),'card '+p.kind,'')
    const kind=make('span',card,'kind','')
    make('span',kind,'num',p.i+1);kind.append(labels[p.kind])
    make('strong',card,'',p.label);make('p',card,'',p.description);make('small',card,'',p.source)
    const marker=make('button',$('#frame'),'marker '+side+' '+p.kind,'')
    marker.setAttribute('aria-label','Annotation '+(p.i+1)+' '+p.label)
    make('span',marker,'num',p.i+1)
    Object.assign(marker.style,{left:(100*x/width)+'%',top:(100*y/height)+'%',width:(100*w/width)+'%',height:(100*h/height)+'%'})
    const line=document.createElementNS('http://www.w3.org/2000/svg','path')
    line.setAttribute('class',p.kind);$('svg').append(line)
    const highlight=()=>{for(const a of pairs)for(const el of [a.card,a.marker,a.line])el.classList.toggle('active',a.card===card)}
    card.onmouseenter=marker.onmouseenter=card.onfocus=marker.onfocus=highlight
    card.onclick=()=>{highlight();marker.scrollIntoView({block:'nearest'})}
    marker.onclick=()=>{highlight();card.focus()}
    pairs.push({side,card,marker,line})
  }
  requestAnimationFrame(lines)
}
for(const button of document.querySelectorAll('[data-filter]'))button.onclick=()=>{
  filter=button.dataset.filter;offset=0
  for(const b of document.querySelectorAll('[data-filter]'))b.setAttribute('aria-pressed',String(b===button))
  render()
}
$('#pager').onclick=()=>{offset=$('#pager').textContent==='First six'?0:offset+6;render()}
$('#open').onclick=()=>{const d=$('dialog');if(!d.querySelector('img')){const i=$('#shot').cloneNode();i.removeAttribute('id');d.append(i)}d.showModal()}
$('dialog button').onclick=()=>$('dialog').close()
new ResizeObserver(lines).observe($('#layout'));window.addEventListener('scroll',lines);$('#shot').onload=lines
render()
</script></html>`
}
module.exports = { board }
