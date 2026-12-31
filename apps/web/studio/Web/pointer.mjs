// The same dot as the SPACE entrance. Only the two grip arcs are local to the player.
const hand=new Set(['medium','paper','bass','sugi','pad','jack','cans','cable','swivel','range','K_Dial'])
const interactive='button:enabled,a[href],summary,input:not(:disabled)'
export function spacePointer(a,lead){
 const root=document.documentElement,canvas=a.canvas
 const layer=document.createElement('div')
 layer.className='space-cursor-layer space-cursor-layer--tone-light'
 layer.setAttribute('aria-hidden','true')
 layer.innerHTML='<div class="space-handle"><div class="space-grip"><svg viewBox="0 0 32 32" fill="none" stroke-linecap="round"><path d="M10 8a10 10 0 0 0 0 16"/><path d="M22 8a10 10 0 0 1 0 16"/></svg><i class="space-cursor-dot"></i></div></div>'
 document.body.append(layer)
 const base=layer.firstElementChild,g=base.firstElementChild,dot=g.lastElementChild
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 let active=false,scene=false,held=false,over=null,pressed=null,x=0,y=0,heading=0,releaseAnim
 function state(name){
    if(base.dataset.state===name)return
    base.dataset.state=name
    const key=({ready:'dragReady',grip:'dragging',dock:'dragging',click:'hover',over:'hover',place:'hover'})[name]
    dot.className='space-cursor-dot'+(key?' space-cursor-dot--'+key:'')
 }
 function shape(hit){
    const id=hit?.id
    if(!id)return state('idle')
    if(id==='place')return state('place')
    return state((hand.has(id)||hit?.grabbable)?held?'grip':'ready':held?'click':'over')
 }
 function attract(hit){
    let dx=0,dy=0
    if(hit?.id==='cable'&&hit.point){
       const [u,v]=a.project(hit.point)
       // Use the closest point only for the mark. Never bend the ray used to pick.
       const rect=canvas.getBoundingClientRect()
       const sx=u+rect.x-x,sy=v+rect.y-y,k=Math.min(.74,4/Math.max(.01,Math.hypot(sx,sy)))
       dx=sx*k;dy=sy*k
       const i=hit.index
       const start=lead.points[Math.max(0,i-1)],end=lead.points[Math.min(lead.points.length-1,i+1)]
       if(start&&end){
         const [x0,y0]=a.project(start),[x1,y1]=a.project(end)
         const angle=Math.atan2(y1-y0,x1-x0)*180/Math.PI-90
         heading=angle+180*Math.round((heading-angle)/180)
       }
    }else heading=0
    g.style.setProperty('--handle-angle',heading.toFixed(1)+'deg')
    g.style.transform='translate('+dx.toFixed(2)+'px,'+dy.toFixed(2)+'px)'
 }
 function hover(hit){
    if(held||!active||!scene)return
    if(hit?.id==='cable'||over?.id==='cable')attract(hit)
    over=hit;shape(hit)
 }
 function hide(){
    if(!active)return
    active=scene=false;over=null
    layer.classList.remove('space-cursor-layer--visible')
    root.classList.remove('space-pointer-active')
 }
 function move(e){
    if(!e.isPrimary||e.pointerType==='touch'){if(e.pointerType==='touch')hide();return}
    x=e.clientX;y=e.clientY
    if(!active){
       active=true
       root.classList.add('space-pointer-active')
       layer.classList.add('space-cursor-layer--visible')
    }
    base.style.transform='translate3d('+x+'px,'+y+'px,0)'
    const was=scene;scene=e.target===canvas
    if(held)return
    if(!scene){
       const el=e.target.closest?.(interactive)
       if(was)attract(null)
       over=el?{id:el.type==='range'?'range':'link'}:null
       shape(over)
    }else if(!was)hover(null)
 }
 function press(hit){
    if(!active)return
    releaseAnim?.cancel()
    held=true;pressed=hit
    attract(hit);shape(hit)
 }
 function release(cancel=false){
    if(!held)return
    const grip=base.dataset.state==='grip'||base.dataset.state==='dock'
    if(pressed?.id==='K_Dial'||pressed?.id?.startsWith('Q_Knob'))attract(null)
    held=false;pressed=null
    if(!cancel&&!reduced.matches&&active){
       releaseAnim=g.animate([{scale:grip?.77:.80},{scale:grip?1.12:1.06,offset:.52},{scale:1}],
          {duration:grip?265:185,easing:'cubic-bezier(.18,.68,.32,1)'})
    }
    if(!active||cancel)over=null
    shape(over)
 }
 function rotate(steps){
    if(!held||!active)return
    state('grip')
    if(!reduced.matches)g.style.setProperty('--handle-angle',steps*15+'deg')
 }
 function dock(v){if(held&&hand.has(pressed?.id))state(v?'dock':'grip')}
 for(const name of ['pointermove','pointerover'])window.addEventListener(name,move,{capture:true,passive:true})
 window.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary)return
    move(e)
    if(!scene&&over)press(over)
 },true)
 window.addEventListener('pointerup',e=>{if(e.isPrimary&&e.button===0){release();move(e)}},true)
 window.addEventListener('pointercancel',()=>{release(true);hide()},true)
 window.addEventListener('blur',()=>{release(true);hide()})
 document.addEventListener('visibilitychange',()=>{if(document.hidden){release(true);hide()}})
 document.addEventListener('pointerout',e=>{if(!e.relatedTarget)hide()})
 return {hover,press,dock,rotate,release}
}
