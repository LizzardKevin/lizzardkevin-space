import * as T from 'three'
import {archiveMentions} from '../../src/content/archiveMentions.ts'
import {inkVertex,inkFragment,setInkGrid} from '../Web/ink.mjs'
import {wrap} from '../Web/pixel-gallery.mjs'
const {clamp}=T.MathUtils

// Two bands share one texture. The top band is stationary. The lower one
// carries the current paragraph and a short buffer above and below the page.
const vertexShader=inkVertex+`
 varying vec2 v;
 void main(){
    v=uv;
    vec4 eye=modelViewMatrix*vec4(position,1.);
    inkView(eye);
    gl_Position=projectionMatrix*eye;
 }
`
const fragmentShader=inkFragment+`
 varying vec2 v;
 uniform sampler2D glyphs;
 uniform vec2 grid;
 uniform vec3 sheet,rail;
 uniform float amount,t,paperLight;
 void main(){
    vec2 q=vec2(v.x,1.-v.y);
    float body=step(sheet.x,q.y);
    vec2 uv=vec2(q.x,1.-q.y*sheet.y-body*sheet.z);
    float fade=body<.5?1.:smoothstep(sheet.x,sheet.x+.028,q.y)*(1.-smoothstep(.948,.997,q.y));
    float shown=rail.z*step(sheet.x+.016,q.y)*step(q.y,.971);
    float bar=inkRail(q,vec3(.961,rail.xy),shown);
    vec4 type=blackType(glyphs,q,uv,grid,sheet.y,fade,t,bar);
    float grain=pixelNoise(floor(q*grid));
    float born=1.-smoothstep(amount-.035,amount+.020,q.y+.022*(grain-.5));
    gl_FragColor=vec4(type.rgb,type.a*born*paperLight);
    #include <colorspace_fragment>
 }
`
const family='"SPACE Ink","Microsoft YaHei","PingFang SC",sans-serif'
const font=size=>'400 '+Math.round(size)+'px '+family
const black='#000',secondary='rgba(0,0,0,.81)',muted='rgba(0,0,0,.62)'
export function makeReader(a,editions){
 let lang=''
 const u={paperLight:{value:1},glyphs:{value:null},sheet:{value:new T.Vector3()},grid:{value:new T.Vector2()},
    rail:{value:new T.Vector3()},t:{value:0},amount:{value:0}}
 const material=new T.ShaderMaterial({uniforms:u,vertexShader,fragmentShader,transparent:true,depthWrite:false,toneMapped:false})
 const panel=new T.Mesh(new T.PlaneGeometry(1,1),material)
 panel.name='STUDIO Archive';panel.frustumCulled=false;panel.renderOrder=16
 const W=960,c=document.createElement('canvas'),pen=c.getContext('2d',{willReadFrequently:true})
 const positions={profile:0,journal:0}
 let rows=[],links=[],kind='',width=0,H=0,size=0,head=0,top=-1,offset=0,goal=0,limit=0,spare=0,thumb=0
 function compose(){
    const data=editions[lang]
    const x=44,max=W-119
    let y=size*.44
    rows=[];links=[]
    function line(txt,h=size,color=black,step=1.49,works=false){
       pen.font=font(h)
       const ranges=works?archiveMentions(txt,lang,kind):[]
       let cursor=0
       for(const text of wrap(pen,txt,max)){
          const cy=y+.585*h
          rows.push({text,h,x,y:cy,color})
          // wrap trims spaces. Match against the original paragraph so both
          // halves of a name split across lines keep the same destination.
          if(ranges.length){
             const from=txt.indexOf(text,cursor)
             cursor=from+text.length
             for(const {id,start,end} of ranges){
                if(start>=cursor||end<=from)continue
                const edge=i=>x+pen.measureText(text.slice(0,Math.max(0,i-from))).width
                links.push({id,y:cy,left:edge(start),right:edge(end)})
             }
          }
          y+=step*h
       }
    }
    if(kind==='profile'){
       const {identity,sections,links:contacts}=data.profile
       const [name,nick]=identity.displayName.split(' / ')
       line(name,size*1.81,black,1.11)
       if(nick)line(nick,size*1.16,secondary,1.58)
       y+=size*.39
       line(identity.bio)
       for(const s of sections){
          y+=size*.7
          line(s.title,1.08*size,black,1.4)
          line(s.summary,size,black,1.49,true)
       }
       y+=size*.7
       line(lang==='en'?'Contact':'联系方式',1.08*size,black,1.4)
       // Align the values and keep even the longest address on one line.
       const labelSize=size*.84
       pen.font=font(labelSize)
       const indent=Math.max(...contacts.map(link=>pen.measureText(link.label).width))+size*.6
       pen.font=font(size)
       const longest=Math.max(...contacts.map(link=>pen.measureText(link.value).width))
       const h=Math.min(size,Math.floor(size*(max-indent)/longest))
       pen.font=font(h)
       for(const {label,value,href} of contacts){
          const cy=y+.585*size,left=x+indent
          rows.push({text:label,h:labelSize,x,y:cy,color:secondary},{text:value,h,x:left,y:cy,color:black})
          if(href)links.push({href,y:cy,left,right:left+pen.measureText(value).width})
          y+=size*1.49
       }
    }else{
       for(const s of data.journal){
          line(s.number+'   /   '+s.period,.79*size,secondary,1.77)
          line(s.title,size*1.31,black,1.43)
          y+=size*.15
          for(const body of s.paragraphs){line(body,size,black,1.49,true);y+=size*.48}
          y+=size*.97
       }
    }
    limit=Math.max(0,y+size*.51-(H-head))
    thumb=Math.max(.085,(H-head)/y*(.955-head/H))
 }
 function at(y){
    const span=.955-head/H,first=head/H+.016+(limit?y/limit:0)*(span-thumb)
    u.rail.value.set(first,first+thumb,+!!limit)
    if(top<0||y<top||y-top>spare){
       top=Math.max(0,Math.floor(y-spare*.5))
       pen.clearRect(0,0,W,c.height)
       pen.textBaseline='middle'
       const tab=kind==='profile'?0:1
       const tabs=lang==='en'?['Profile','Dev Log']:['个人简介','开发日志']
       for(const [i,s] of tabs.entries()){
          const x=36+i*W*.327
          pen.font=font(size*.93)
          pen.fillStyle=i===tab?black:muted
          pen.fillText(s,x+size*.53,head*.445)
          if(i===tab){
             pen.fillStyle=black
             pen.fillRect(x,head*.435-size*.148,size*.298,size*.298)
          }
       }
       pen.strokeStyle=muted;pen.lineWidth=5;pen.lineCap='square'
       pen.beginPath()
       for(const n of [-1,1]){
          pen.moveTo(W-72,head*.42+n*16);pen.lineTo(W-40,head*.42-n*16)
       }
       pen.stroke()
       pen.fillStyle='rgba(0,0,0,.5)'
       for(let x=34;x<W-25;x+=13)pen.fillRect(x,head*.873,5,4)
       pen.save();pen.beginPath();pen.rect(0,head,W,c.height-head);pen.clip()
       for(const r of rows){
          const py=head+r.y-top
          if(py+r.h<head)continue
          if(py-r.h>c.height)break
          pen.font=font(r.h);pen.fillStyle=r.color
          pen.fillText(r.text,r.x,py)
       }
       pen.fillStyle=black
       for(const {left,right,y} of links){
          pen.fillRect(left,Math.round(head+y-top+size*.55),right-left,Math.round(size*.08))
       }
       pen.restore()
       u.glyphs.value.needsUpdate=true
    }
    u.sheet.value.set(head/H,H/c.height,(y-top)/c.height)
    positions[kind]=limit?y/limit:0
 }
 function layout(next,w,ratio){
    w=Math.max(1,Math.round(w))
    const height=Math.round(W/ratio)
    const language=document.documentElement.lang==='en'?'en':'zh'
    if(kind===next&&width===w&&H===height&&lang===language)return false
    lang=language
    width=w;H=height;kind=next
    size=Math.round(W*clamp(22/w,.046,.065))
    if(lang==='en')size=Math.round(size*.84)
    head=Math.round(size*2.13)
    spare=Math.round(size*10)
    c.width=W;c.height=H+spare
    compose()
    u.glyphs.value?.dispose()
    const tex=u.glyphs.value=new T.CanvasTexture(c)
    tex.anisotropy=4
    setInkGrid(u.grid.value,w,ratio)
    top=-1;offset=goal=limit*positions[kind]
    at(offset)
    return true
 }
 function dots(){
    // Sample the same letters that are being read, including the current scroll.
    const pts=[],data=pen.getImageData(0,0,W,c.height).data
    const step=Math.max(2,Math.floor(size/17))
    for(let y=1;y<H*.977;y+=step){
       const k=W*Math.round(y+(y>=head?offset-top:0))
       for(let x=1;x<W;x+=step)if(data[(k+x)*4+3]>97)pts.push(x/W,1-y/H)
    }
    return new Float32Array(pts)
 }
 function tick(now,dt,progress){
    const amount=clamp((progress-.478)/.522,0,1)*1.05
    let dirty=u.amount.value!==amount
    u.amount.value=amount
    u.t.value=a.reduced?0:now*.001
    panel.visible=amount>0
    if(offset!==goal&&progress===1){
       offset=a.reduced?goal:T.MathUtils.damp(offset,goal,21,Math.min(dt,.1))
       if(Math.abs(goal-offset)<.18)offset=goal
       at(offset);dirty=true
    }
    return dirty
 }
 function scroll(px){
    goal=clamp(goal+px*W/width,0,limit)
    a.invalidate()
 }
 function jump(y){
    goal=offset=clamp(y,0,limit);at(offset);a.invalidate()
 }
 function control(uv){
    if(uv.y<1-head/H)return ''
    return uv.x>.82?'close':uv.x<.335?'profile':uv.x<.69?'journal':''
 }
 function linkAt(uv){
    const x=uv.x*W,v=1-uv.y
    if(!links.length||uv.x>.92||v<=head/H||v>.985||v>=u.amount.value)return
    const y=v*H-head+offset
    return links.find(link=>Math.abs(y-link.y)<size*.7&&x>=link.left-size*.1&&x<=link.right+size*.1)
 }
 function beginDrag(uv){
    if(1-uv.y<head/H||!limit)return null
    const rail=uv.x>.92
    if(!rail)goal=offset
    if(rail&&(1-uv.y<u.rail.value.x||1-uv.y>u.rail.value.y))
       jump(limit*(1-uv.y-head/H-.016-thumb*.5)/(.955-head/H-thumb))
    return {rail,v:uv.y,start:offset,slope:rail?-limit/(.955-head/H-thumb):H}
 }
 function drag(grip,v){if(grip&&v!=null)jump(grip.start+(v-grip.v)*grip.slope)}
 return {panel,layout,dots,tick,control,linkAt,scroll,beginDrag,drag,
    get scrollTop(){return offset},get scrollMax(){return limit},get kind(){return kind}}
}
