import * as T from 'three'
import {bindLanguageInk} from './language-ink.mjs'

// The tab stays in its socket. The acrylic above it can flex like a thin leaf spring.
export function bindStandee(a,spec,fx,voices){
 const panel=a.chosen(spec.swing),base=a.chosen(spec.fixed)
 const axis=new T.Vector3(...spec.axisGLB).normalize(),rest=panel.quaternion.clone()
 const limit=T.MathUtils.degToRad(spec.maxAngleDeg)
 let z=0,omega=0,contact=false,last=-Infinity
 const hello=handwriting(a,spec)
 const speech=subtitles(a,spec,fx)
 let previous=-1,deck=[]
 function greet(){
    tap(1.1)
    if(!a.reduced)omega=1.11
    const [x]=a.project(spec.pivotGLB)
    if(!deck.length){
       deck=voices.map((_,i)=>i)
       for(let i=deck.length-1;i>0;i--){
          const j=Math.floor(Math.random()*(i+1))
          ;[deck[i],deck[j]]=[deck[j],deck[i]]
       }
       if(deck.at(-1)===previous)deck.reverse()
    }
    const line=voices[previous=deck.pop()]
    fx.unlock();fx.play('touch',{gain:.55,pan:T.MathUtils.clamp(2*x/a.size[0]-1,-1,1)})
    hello.mesh.visible=false;speech.mesh.visible=false
    if(line.id==='greeting')hello.start()
    else speech.start(line)
    a.invalidate()
 }
 const print=a.chosen(spec.print)
 const ink=print.material
 ink.alphaTest=.42;ink.transparent=false;ink.depthWrite=true;ink.side=T.DoubleSide
 ink.map.anisotropy=8
 for(const parent of [panel,base])parent.traverse(o=>{
    if(!o.isMesh||o===print||!o.material.transparent)return
    o.material.depthWrite=false
    o.material.side=T.DoubleSide
    o.renderOrder=o.name==='MS_FootShadow'?3:o.name==='MS_PolishedCut'?9:6
 })
 function tap(force=1){
    const t=performance.now()
    if(t-last<134)return
    last=t
    omega=T.MathUtils.clamp(omega+force*1.01,-1.1,1.15)
    a.invalidate()
 }
 function hover(on){
    if(contact===on)return
    contact=on
    if(on)tap(.82)
    else omega-=.118
 }
 function tick(dt){
    const writing=hello.frame()||speech.frame()
    const target=contact?.0045:0
    if(Math.abs(z-target)<.000008&&Math.abs(omega)<.00008)return writing
    if(a.reduced){omega=0;z=target}
    else{
       const t=Math.min(.085,dt),w=19.3,d=5.4,y=z-target,b=(omega+d*y)/w
       const decay=Math.exp(-d*t),c=Math.cos(w*t),s=Math.sin(w*t)
       z=target+decay*(y*c+b*s)
       omega=decay*w*(b*c-y*s)-d*(z-target)
       if(Math.abs(z)>limit){z=Math.sign(z)*limit;omega*=-.28}
    }
    panel.quaternion.setFromAxisAngle(axis,z).multiply(rest)
    panel.updateMatrixWorld()
    return true
 }
 function close(){hello.mesh.visible=false;speech.mesh.visible=false;a.invalidate()}
 return {panel,base,tap,greet,close,hover,tick,hello:hello.mesh,caption:speech.mesh,get angle(){return z},hit(ray){
    if(!panel.visible)return
    const face=ray.intersectObject(panel,true)[0]||ray.intersectObject(base,true)[0]
    return face?{id:'standee',d:face.distance}:null
 }}
}

// A small stroke drawing in the same oblique plane as the piece of acrylic.
// The path order follows the handwritten note, down to the drop under the !.
function handwriting(a,spec){
 const paths=[
    'M46 36 C48 8 25 4 14 24 C0 52 14 94 39 75',
    'M64 44 Q63 59 63 74','M67 23 Q74 26 76 36',
    'M103 52 C87 37 81 82 93 79 Q102 77 105 54 Q103 74 106 81',
    'M127 23 Q131 33 128 91','M145 25 Q146 56 144 94',
    'M170 63 C156 72 159 109 174 104 C186 100 188 54 170 63',
    'M223 48 Q217 66 216 88','M213 106 L215 121 Q231 102 218 104 L213 108'
 ].map(d=>{
    const path=document.createElementNS('http://www.w3.org/2000/svg','path')
    path.setAttribute('d',d)
    return [new Path2D(d),path.getTotalLength()]
 })
 const length=paths.reduce((s,[,l])=>s+l,0)
 const canvas=document.createElement('canvas')
 canvas.width=944;canvas.height=528
 const ctx=canvas.getContext('2d')
 ctx.scale(4,4);ctx.lineWidth=6.3;ctx.lineCap='round';ctx.lineJoin='round'
 ctx.strokeStyle='#b1d82e'
 const map=new T.CanvasTexture(canvas)
 map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 const ink=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,depthTest:false,toneMapped:false,side:T.DoubleSide})
 const mesh=new T.Mesh(new T.PlaneGeometry(.161,.090).translate(.0805,.003,0),ink)
 mesh.name='Ciallo';mesh.renderOrder=91;mesh.visible=false
 const anchor=new T.Vector3(...spec.pivotGLB).add(new T.Vector3(.010,.108,.001))
 const u=new T.Vector3(...spec.axisGLB),cursor=new T.Vector3()
 mesh.position.copy(anchor);mesh.rotation.y=T.MathUtils.degToRad(spec.azimuthDeg)
 a.scene.add(mesh)
 let startTime=-Infinity,last=-1
 function start(){startTime=performance.now();last=-1;mesh.visible=true}
 function frame(){
    if(!mesh.visible)return false
    const t=(performance.now()-startTime)*.001
    if(!a.touch&&t>2.22){mesh.visible=false;return true}
    const reveal=a.reduced?1:Math.min(1,t/.755)
    if(reveal!==last){
       let remain=length*reveal
       ctx.clearRect(0,0,236,132)
       for(const [path,n] of paths){
          if(remain<=0)break
          ctx.setLineDash(remain>=n?[]:[remain,n+1]);ctx.stroke(path);remain-=n
       }
       last=reveal;map.needsUpdate=true
    }
    ink.opacity=a.touch?1:1-T.MathUtils.smoothstep(t,1.75,2.22)
    const bounce=a.reduced?0:Math.exp(-5*t)*Math.sin(12*t)
    // Stay anchored above the head. Only limit the lettering when a macro
    // lens or the narrow side of a phone would cut off the exclamation mark.
    const [w,h]=a.size
    const [x,y]=a.project(anchor)
    const probe=(dx,dy)=>{cursor.copy(anchor).addScaledVector(u,dx);cursor.y+=dy;return a.project(cursor)}
    const [right]=probe(.161,0),[,top]=probe(0,.048)
    const margin=x>w-160?66:14
    const height=Math.max(1,y-top)
    const fitX=right>x?(w-14-x)/Math.max(1,right-x):(x-14)/Math.max(1,x-right)
    const factor=T.MathUtils.clamp(Math.min(fitX,(y-margin+height*.31)/height),.22,a.touch?.66:w<630?.365:.39)
    mesh.scale.setScalar(factor)
    const lower=Math.max(0,margin+factor*height-y)
    const spare=Math.max(0,y-margin-factor*height)
    const clearance=Math.min(.036,.048*spare/height)
    mesh.position.y=anchor.y+clearance-.048*lower/height+.005*bounce+.004*(1-ink.opacity)
    mesh.position.x=anchor.x;mesh.position.z=anchor.z
    if(spare<.13*height&&fitX>factor+.19)mesh.position.addScaledVector(u,.027)
    mesh.rotation.z=-.035+.064*bounce
    return true
 }
 return {mesh,start,frame}
}

// Phrase changes use the same audio clock that starts the spoken sample.
// The small floating sign maintains its world orientation during pointer orbit.
function subtitles(a,spec,fx){
 const english={
    report:[['Rhine Lab’s','Head of Ecology,'],['Muelsyse.'],['But you and I'],['can skip the','formalities,'],['Doctor.'],['After all,'],['we’ve been','friends for ages.']],
    hello:[['Before you','get to work,'],['let’s chat','for a bit.']]
 }
 const breaks={'应该不需要这么正式的问候吧，':['应该不需要这么','正式的问候吧，'],'莱茵生命，生态科主任，':['莱茵生命，','生态科主任，']}
 const canvas=document.createElement('canvas')
 canvas.width=1536;canvas.height=360
 const pen=canvas.getContext('2d')
 pen.font='400 148px "SPACE Ink","Microsoft YaHei",sans-serif'
 pen.textBaseline='middle';pen.lineJoin='round';pen.lineWidth=8
 pen.strokeStyle='rgba(248,250,241,.91)';pen.fillStyle='#6a901a'
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
 const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,depthTest:false,toneMapped:false,side:T.DoubleSide})
 const mesh=new T.Mesh(new T.PlaneGeometry(1,360/1536).translate(.5,0,0),mat)
 bindLanguageInk(a,mat)
 mesh.name='MS_Speech';mesh.visible=false;mesh.renderOrder=92
 mesh.rotation.y=T.MathUtils.degToRad(spec.azimuthDeg)
 a.scene.add(mesh)
 const dir=new T.Vector3(...spec.axisGLB)
 const pos=new T.Vector3(...spec.pivotGLB).add(new T.Vector3(.009,.107,.005))
 let take,at=0,index=-1
 const clock=()=>fx.context?.currentTime??performance.now()*.001
 window.addEventListener('studio-language',()=>{
    if(!mesh.visible)return
    index=-1
    frame()
    a.invalidate()
 })
 function start(line){
    mesh.visible=true;take=line;index=-1
    at=clock()
    frame()
 }
 function frame(){
    if(!mesh.visible)return false
    const t=clock()-at
    if(!a.touch&&t>take.duration+.63){mesh.visible=false;return true}
    let n=0
    while(n+1<take.lines.length&&t>=take.lines[n+1][0])n++
    if(n!==index){
       index=n
       const en=document.documentElement.lang==='en',words=take.lines[n][1]
       const rows=en?english[take.id][n]:breaks[words]??[words]
       mesh.userData.text=rows.join(en?' ':'')
       pen.clearRect(0,0,1536,360)
       const maxWidth=Math.max(...rows.map(line=>pen.measureText(line).width))
       const ratio=Math.min(1,(en?1100:1500)/maxWidth)
       pen.save();pen.scale(ratio,ratio)
       for(let j=0;j<rows.length;j++){
          const y=180+163*(j-(rows.length-1)*.5)
          pen.strokeText(rows[j],18,y/ratio);pen.fillText(rows[j],18,y/ratio)
       }
       pen.restore()
       map.needsUpdate=true
    }
    const [w,h]=a.size,[x,y]=a.project(pos),[u]=a.project(pos.clone().addScaledVector(dir,.2))
    const pixels=Math.max(1,Math.abs(u-x))
    const size=T.MathUtils.clamp(Math.min(.2*(w-13-x)/pixels,(a.touch?105:58)/pixels),.061,a.touch?.25:.132)
    mesh.scale.setScalar(size)
    const since=t-take.lines[n][0]
    mesh.position.copy(pos)
    const clearance=y-18-.122*size*pixels/.2
    mesh.position.y+=Math.min(.036,.2*clearance/pixels)
    if(clearance<.12*pixels&&w-x-pixels*size/.2>pixels*.14)mesh.position.addScaledVector(dir,.029)
    if(!a.reduced)mesh.position.y-=.0025*Math.exp(-since*28)
    mat.opacity=(a.reduced?1:T.MathUtils.smoothstep(since,0,.106))*(a.touch?1:1-T.MathUtils.smoothstep(t,take.duration+.29,take.duration+.63))
    return true
 }
 return {mesh,start,frame}
}
