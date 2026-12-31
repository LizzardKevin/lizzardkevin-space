import * as T from 'three'
import {darkDesk} from './desk-tone.mjs'
const V=T.Vector3
const floor=-.022
// Integrate soft contact along the ground projection. Each small sample
// contributes optical depth in proportion to its projected arc length.
// A vertical run therefore casts no folded ribbon or oversized end spike.
export function trace(scene,name,capacity){
 const g=new T.InstancedBufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3))
 g.setIndex([0,1,2,0,2,3])
 const samples=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4)
 samples.setUsage(T.DynamicDrawUsage)
 g.setAttribute('stamp',samples)
 g.instanceCount=0
 const strength={value:0},night={value:false}
 const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,uniforms:{strength,night},
    vertexShader:`attribute vec4 stamp;
    varying vec2 local;
    varying float density;
    void main(){
      local=position.xy;
      density=stamp.w;
      vec2 p=stamp.xy+vec2(position.x,-position.y)*stamp.z;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p.x,0.,p.y,1.);
    }`,
    fragmentShader:`varying vec2 local;
    varying float density;
    uniform float strength;
    uniform bool night;
    void main(){
      float r2=dot(local,local);
      float kernel=exp(-5.12*r2)*(1.-smoothstep(.75,1.,r2));
      gl_FragColor=vec4(night?vec3(0.):vec3(.075,.065,.058),1.-exp(-strength*density*kernel*(night?2.:1.)));
    }`
 })
 material.onBeforeRender=renderer=>{night.value=darkDesk(renderer)}
 const shade=new T.Mesh(g,material)
 shade.position.y=floor+.00001
 shade.frustumCulled=false
 shade.renderOrder=-8
 shade.name=name
 shade.raycast=()=>{}
 scene.add(shade)
 let count=0
 function segment(a,b,radius,steps,cutoff,base,softness,decay){
    const dx=b.x-a.x,dz=b.z-a.z,dy=b.y-a.y
    const len=Math.hypot(dx,dz)
    if(Math.min(a.y,b.y)>floor+radius+cutoff||len<1e-7)return
    const splits=Math.min(steps,Math.ceil(len/.00155))
    for(let j=0;j<splits;j++){
       const u=(j+.5)/splits
       const h=Math.max(0,a.y+dy*u-floor-radius)
       if(h>=cutoff)continue
       const sigma=softness+.27*h
       const falloff=Math.exp(-decay*h)*(1-T.MathUtils.smoothstep(h,cutoff/3,cutoff))
       const density=base*len*falloff/(splits*2.506628*sigma)
       samples.setXYZW(count++,a.x+dx*u+.00062+h*.21,a.z+dz*u-.00032-h*.11,3.2*sigma,density)
    }
 }
 function commit(){
    g.instanceCount=count
    shade.visible=count>0
    samples.needsUpdate=true
    count=0
 }
 return {segment,commit,strength}
}
function cableShadow(scene,lead){
 const wire=trace(scene,'Shadow_Cable',lead.points.length*8)
 const plug=trace(scene,'Shadow_Plug',40)
 const from=new V(),to=new V(),tip=new V()
 // Length and radius of the boot, rubber grip, collar and metal pin in metres.
 const sections=[[.008,.003],[.028,.0048],[.031,.00448],[.033,.00272],[.0474,.00175]]
 let lastVersion=-1
 return alpha=>{
    wire.strength.value=plug.strength.value=alpha
    const version=lead.wire.geometry.attributes.position.version
    if(lastVersion===version)return
    lastVersion=version
    const line=lead.points
    for(let i=1;i<line.length;i++){
       wire.segment(line[i-1],line[i],.00192,8,.042,.82,.00184,62)
    }
    wire.commit()
    // Project each circular section at its own height. When the shoulder
    // meets the jack, all sections are above the contact falloff.
    const tail=line[line.length-1]
    from.copy(tail)
    lead.tip(tip)
    for(const [end,r] of sections){
       to.lerpVectors(tail,tip,end/.0474)
       plug.segment(from,to,r,16,.027,.95,.0011+.52*r,114)
       from.copy(to)
    }
    plug.commit()
 }
}
export function contacts(a,lead,cards){
 const wire=cableShadow(a.scene,lead)
 const geo=new T.PlaneGeometry(1,1);geo.rotateX(-Math.PI/2)
 function stain(w,h,name){
   const night={value:false}
   const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,uniforms:{amount:{value:0.},night},
     vertexShader:`varying vec2 pt;
      void main(){pt=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
     fragmentShader:`varying vec2 pt;
      uniform float amount;
      uniform bool night;
      void main(){
        vec2 q=max(abs(pt)-vec2(.18,.225),vec2(0.));
        float opacity=exp(-52.*dot(q,q))*amount;
        gl_FragColor=night?vec4(0.,0.,0.,opacity*(2.-opacity)):vec4(.09,.082,.069,opacity);
      }`})
   mat.onBeforeRender=renderer=>{night.value=darkDesk(renderer)}
   const sh=new T.Mesh(geo,mat);sh.name=name;sh.renderOrder=-7;sh.raycast=()=>{}
   a.scene.add(sh)
   return (p,angle,height,opacity)=>{
      sh.visible=height<.17
      if(!sh.visible)return
      sh.position.set(p.x+height*.28,floor+.00002,p.z-height*.16);sh.rotation.y=angle
      sh.scale.set(w*1.57+height*.82,1,h*1.48+height*.82)
      mat.uniforms.amount.value=opacity*Math.exp(-height*34)
   }
 }
 const keys=cards.map(o=>stain(o.sizeMM[0]*.001,o.sizeMM[1]*.001,'Shadow_'+o.node))
 function frame(){
    const alpha=a.settings.active.shadow
    wire(alpha)
    cards.forEach((o,i)=>{
       const ob=a.chosen(o.node)
       keys[i](ob.position,ob.rotation.y+o.angle*Math.PI/180,Math.max(0,ob.position.y-floor-o.sizeMM[2]*.0005),alpha*.53)
    })
 }
 return {frame,stain}
}
