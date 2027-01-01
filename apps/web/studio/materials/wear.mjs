import * as T from 'three'

export const wearFields=[
 ['scratch','划痕强度',0,1,.01,'%'],
 ['quantity','划痕密度',0,1,.01,'%'],
 ['dent','起伏强度',0,1,.01,'%'],
 ['pitch','起伏尺度',.8,15,.1,' mm'],
 ['print','指纹浓度',0,1,.01,'%'],
 ['width','指纹宽度',9,36,.5,' mm'],
 ['angle','指纹角度',-180,180,1,'°']
]
export function freshWear(){
 return {scratch:.56,quantity:.44,dent:.31,pitch:3.4,print:.41,width:15.5,angle:-23,clean:false,marks:{}}
}
export function readWear(value){
 const obj=freshWear()
 if(!value)return obj
 for(const [key,,min,max] of wearFields){
   if(Number.isFinite(value[key]))obj[key]=T.MathUtils.clamp(value[key],min,max)
 }
 obj.clean=value.clean===true
 for(const id of ['core','radio']){
   const mark=value.marks?.[id]
   if(Array.isArray(mark)&&mark.length===6&&mark.every(Number.isFinite))obj.marks[id]=mark.slice()
 }
 return obj
}
export const anchorFor=(device,v)=>v.marks[device]||
 (device==='core'?[103,33,43,0,0,1]:[15,11,9.7,0,0,1])

// Seeded, seamless tangent-space masks. The same scuffs are under both lenses.
function random(seed){
 return ()=>{
   seed=Math.imul(1664525,seed)+1013904223|0
   return (seed>>>0)/4294967296
 }
}
function cutMap(){
 const r=random(517271),N=2048
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=N
 const c=canvas.getContext('2d',{alpha:false})
 c.fillStyle='black';c.fillRect(0,0,N,N)
 c.globalCompositeOperation='lighter'
 const colors=['#ff0000','#00ff00','#0000ff']
 function line(col,x,y,length,a,width,amount){
   const bend=(r()-.5)*length*.053, slope=(r()-.5)*width*2
   for(const dx of [0,-N,N])for(const dy of [0,-N,N]){
     const px=x+dx,py=y+dy
     if(px < -length||px>N+length||py < -length||py>N+length)continue
     c.save();c.translate(px,py);c.rotate(a)
     const g=c.createLinearGradient(-length/2,0,length/2,0)
     for(const [f,v] of [[0,0],[.12,.64],[.36,1],[.67,.85],[.84,.49],[1,0]])
       g.addColorStop(f,colors[col]+Math.round(255*v).toString(16).padStart(2,'0'))
     c.strokeStyle=g;c.globalAlpha=amount
     c.lineWidth=width;c.lineCap='round'
     c.beginPath();c.moveTo(-length/2,0);c.quadraticCurveTo(0,bend,length/2,slope);c.stroke()
     c.restore()
   }
 }
 for(let channel=0;channel<3;channel++){
   const count=[35,108,270][channel]
   for(let k=0;k<count;k++){
     const x=r()*N,y=r()*N,a=r()*Math.PI
     const len=16+Math.pow(r(),2)*[255,165,112][channel]
     const width=.59+r()*1.16
     const force=.34+r()*.61
     line(channel,x,y,len,a,width,force)
     if(r()>.67){
       const count=2+r()*5
       for(let j=0;j<count;j++){
         const d=(r()-.5)*49
         line(channel,x+Math.cos(a+Math.PI*.5)*d,y+Math.sin(a+Math.PI*.5)*d,
           len*(.23+.73*r()),a+(r()-.5)*.16,width*.77,.18+r()*.61)
       }
     }
   }
 }
 // A couple of intersecting scuffs near the main thumb contact.
 for(const [x,y,a,l] of [[.869,.676,-.42,115],[.854,.687,-.48,143],[.797,.731,1.09,94],[.837,.678,-.53,64],[.816,.725,.47,129]]){
   line(0,N*x,N*(1-y),l,a,1.4,.87)
 }
 const map=new T.CanvasTexture(canvas)
 map.wrapS=map.wrapT=T.RepeatWrapping
 map.anisotropy=4;map.name='Fine cuts'
 return map
}

// An invented, broken loop pattern. A soft pressure field, islands of oil,
// interrupted ridges and a narrow drag smear keep it unlike an ink stamp.
function oilMap(){
 const n=512,bytes=new Uint8Array(n*n),r=random(75241)
 const smooth=t=>{const k=Math.max(0,Math.min(1,t));return k*k*(3-2*k)}
 const hash=new Float32Array(256*256).map(()=>r())
 const grid=(x,y)=>hash[(x&255)+((y&255)<<8)]
 function noise(x,y){
   const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j)
   return (grid(i,j)*(1-u)+grid(i+1,j)*u)*(1-v)+(grid(i,j+1)*(1-u)+grid(i+1,j+1)*u)*v
 }
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
   const x=(i+.5)/n*2-1,y=(j+.5)/n*2-1
   const wet=noise(x*4.8+4,y*6.8)*.58+.42*noise(x*9.7,y*11.1)
   const lay=Math.hypot(x*(1.12-.12*y)+.04*Math.sin(4*y),y*1.04)
   const pressure=smooth((.975-lay+.48*(wet-.46))/.34)
   if(pressure<.002)continue
   const dx=x+.25*y+.17*y*y-.12+.055*Math.sin(y*5+x*1.9)
   const dy=y+.13-.12*x*x+.025*Math.sin(x*6+y*1.1)
   const arc=Math.hypot(dx,dy*(dy<0?.36:1.15))
   const field=16.8*arc+.28*Math.atan2(dy,dx)+.061*Math.sin(13.*x+7*y)+.051*Math.sin(22*y-8*x)+.26*noise(8*x,11*y)
   const oil=noise(86*x,135*y)
   const ridge=smooth(.46+Math.sin(6.2831853*field)*.74+(oil-.5)*.45)
   const lift=smooth((noise(24*x,32*y)+.4*oil-.31)*2.15)
   const dry=(.53+.47*r())*(.69+.31*wet)
   bytes[j*n+i]=Math.min(255,Math.round(255*pressure*dry*(.09+.935*ridge*lift)))
 }
 const t=new T.DataTexture(bytes,n,n,T.RedFormat)
 t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter
 t.anisotropy=4;t.name='Thumb oil';t.needsUpdate=true
 return t
}
// Gradients of one continuous mould skin. Blend broad sink marks, smaller
// tool drag and lightly pebbled microrelief. No repeated centres, masks or dots.
function mouldMap(){
 const size=512,wrap=size-1, r=random(33871)
 const h=new Float32Array(size*size)
 const sample=(x,y)=>h[(y&wrap)*size+(x&wrap)]
 for(const [radius,count,weight] of [[51,75,.62],[19,435,.91],[6.3,2830,.94],[2.65,13500,.51],[1.2,39500,.27]]){
   for(let k=0;k<count;k++){
     const x=r()*size,y=r()*size,th=r()*Math.PI
     const sx=radius*(.54+r()*.97),sy=sx*(.38+.61*r())
     const a=Math.sin(th),b=Math.cos(th),reach=Math.ceil(sx*1.7)
     const height=(r()>.39?-1:.77)*weight*sy*(r()*.79+.21)
     for(let yy=Math.floor(y)-reach;yy<=y+reach;yy++){
       const cy=yy-y
       for(let xx=Math.floor(x)-reach;xx<=x+reach;xx++){
         const cx=xx-x, u=(b*cx+a*cy)/sx,v=(a*cx-b*cy)/sy
         const w=1-(u*u+v*v)*.36
         if(w>0)h[(yy&wrap)*size+(xx&wrap)] += height*w*w*w*w
       }
     }
   }
 }
 const bytes=new Uint8Array(size*size*4)
 for(let y=0,i=0;y<size;y++)for(let x=0;x<size;x++,i+=4){
   const dx=sample(x-1,y)-sample(x+1,y),dy=sample(x,y-1)-sample(x,y+1)
   bytes[i]=Math.round(127.5+126*Math.tanh(.44*dx))
   bytes[i+1]=Math.round(127.5+126*Math.tanh(.44*dy))
   bytes[i+2]=Math.round(127.5+126*Math.tanh(.043*sample(x,y)))
   bytes[i+3]=255
 }
 const t=new T.DataTexture(bytes,size,size,T.RGBAFormat)
 t.wrapS=t.wrapT=T.RepeatWrapping
 t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter
 t.anisotropy=4;t.name='Mould skin';t.needsUpdate=true
 return t
}
let cut,oil,mould
export function makeWear(){
 const u={
  // The phone coating only samples the separate fingerprint film.
  // Build each shared mask on first shader use, never for discarded materials.
  marksMould:{get value(){return mould??=mouldMap()}},
  marksCut:{get value(){return cut??=cutMap()}},
  marksOil:{get value(){return oil??=oilMap()}},
  marksGain:{value:new T.Vector4()},marksForm:{value:new T.Vector4()},
  touchCenter:{value:new T.Vector3()},touchNormal:{value:new T.Vector3()}
 }
 function apply(v,device){
   const show=v&&!v.clean?v:null
   const vec=u.marksGain.value
   if(!show){vec.set(0,0,0,0);return}
   const radio=device==='radio'
   vec.set(v.scratch,v.dent,v.print,v.quantity)
   u.marksForm.value.set(v.pitch, v.width,T.MathUtils.degToRad(v.angle),radio?87:243)
   const pos=anchorFor(device,v)
   u.touchCenter.value.fromArray(pos);u.touchNormal.value.fromArray(pos,3).normalize()
 }
 return {u,apply}
}
export const marksDecl=`
uniform sampler2D marksCut,marksOil,marksMould;
uniform vec4 marksGain, marksForm;
uniform vec3 touchCenter, touchNormal;
`

// This runs immediately before lights_physical_fragment. Both the ordinary
// specular lobe and the clearcoat see the surface normals and roughness changes.
export const marksRelief=`
float wearCuts=0., wearOil=0.;
float wearCatch=0., wearFold=0.;
if(dot(marksGain.xyz,vec3(1.))>.00001){
  vec2 addr=skinUV/marksForm.w+vec2(.46,.56)+vec2(dot(skinNorm,vec3(.31,-.21,0.)),.0);
  vec3 tracks=texture2D(marksCut,addr).rgb;
  vec3 layers=clamp(vec3(marksGain.w*5.,marksGain.w*2.-.16,(marksGain.w-.48)*1.94),0.,1.);
  float cuts=clamp(dot(tracks,layers),0.,1.);
  wearCuts=marksGain.x*cuts;
  // Local triplanar gradients follow the bends onto the returns. The second
  // octave is rotated, at a different scale, to break up the main flow.
  float unit=marksForm.x*34.;
  vec3 p=skinPos/unit;
  vec3 n0=normalize(skinNorm);
  vec3 pw=pow(abs(n0),vec3(4.));
  pw/=max(.001,dot(pw,vec3(1.)));
  vec3 u1=texture2D(marksMould,p.zy+vec2(.318,.153)).rgb*2.-1.;
  vec3 u2=texture2D(marksMould,p.xz+vec2(.472,.384)).rgb*2.-1.;
  vec3 u3=texture2D(marksMould,p.xy+vec2(.16,.685)).rgb*2.-1.;
  vec3 dr=vec3(0.,u1.y,u1.x)*pw.x+vec3(u2.x,0.,u2.y)*pw.y+vec3(u3.xy,0.)*pw.z;
  vec3 crossGrain=texture2D(marksMould,mat2(.64,.77,-.77,.64)*(skinUV/unit)*2.37).rgb*2.-1.;
  vec2 smallRelief=mat2(.64,-.77,.77,.64)*crossGrain.xy;
  dr+=.34*(labU*smallRelief.x+labV*smallRelief.y);
  float wave=dot(vec3(u1.z,u2.z,u3.z),pw);
  dr-=n0*dot(n0,dr);
  skinWarp=marksGain.y*(.92+.25*wave)*(mat3(viewMatrix)*dr);
  vec3 ripple=skinWarp*.021;
  // Local contact plane. The reverse face cannot pick up a second print.
  vec3 up=abs(touchNormal.y)>.93?vec3(0.,0.,-1.):vec3(0.,1.,0.);
  vec3 U=normalize(cross(up,touchNormal)),V=cross(touchNormal,U);
  vec3 off=skinPos-touchCenter;
  float a=marksForm.z;
  vec2 fp=mat2(cos(a),sin(a),-sin(a),cos(a))*vec2(dot(off,U),dot(off,V));
  vec2 address=fp/vec2(marksForm.y,marksForm.y*1.285)+.5;
  float oil=texture2D(marksOil,address).r;
  wearOil=oil*marksGain.z*smoothstep(.26,.85,dot(normalize(skinNorm),touchNormal))*
    (1.-smoothstep(.09,.35,abs(dot(off,touchNormal))/marksForm.y));
  float height=.09*wearOil-.54*wearCuts;
  vec2 g=vec2(dFdx(height),dFdy(height))*.70;
  vec3 slopeMarks=ripple+vec3(-g,0.);
  normal=normalize(normal+slopeMarks);
  #ifdef USE_CLEARCOAT
    clearcoatNormal=normalize(clearcoatNormal+slopeMarks);

  #endif
  roughnessFactor=clamp(roughnessFactor+.38*wearCuts+.24*wearOil,0.,1.);
  vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
  wearCatch=.19+.81*pow(max(0.,dot(ray,normalize(vec3(-.50,-.18,.86)))),4.);
  wearFold=dot(g,vec2(-.66,.81));
}
`
export const marksFinish=`
// Small cavity shadows and oily highlights have opposite contrast at grazing incidence.
float cutLight=wearCuts*(.17+.55*wearCatch)+.68*wearFold;
float oilLight=wearOil*(.75*wearCatch-.29);
outgoingLight=max(vec3(0.),outgoingLight + vec3(cutLight+oilLight));
`
