import * as T from 'three'
import {plastic,finishes} from '../materials/optics.mjs'
import {makeWear,marksDecl,marksRelief,marksFinish} from '../materials/wear.mjs'
const V=T.Vector3
const replace=(s,from,to)=>{const q=s.replace(from,to);if(s===q)throw Error('没有找到材质着色位置 '+String(from));return q}
function dimensions(mesh){
 const g=mesh.geometry;if(!g.boundingBox)g.computeBoundingBox()
 const mid=g.boundingBox.getCenter(new V()).multiplyScalar(1000)
 const size=g.boundingBox.getSize(new V()).multiplyScalar(1000).toArray()
 return {mid,box:[...size,Math.min(5,size[0]/2,size[1]/2)]}
}
const workMat=(m,k,f)=>{m.customProgramCacheKey=()=>k;m.onBeforeCompile=f;return m}
const coords=`
varying vec3 skinPos;
varying vec3 skinNorm;
uniform vec3 partCentre;
vec3 skinWarp=vec3(0.);
`
const projected=`
 vec3 face=abs(normalize(skinNorm));
 vec3 labU=face.x>face.z?vec3(0,0,1):vec3(1,0,0);
 vec3 labV=vec3(0,1,0);
 if(face.y>max(face.x,face.z)){labU=vec3(1,0,0);labV=vec3(0,0,1);}
 vec2 skinUV=vec2(dot(skinPos,labU),dot(skinPos,labV));
`
function finishWear(wear,part,mid,v){
 const point=v.mark.point.slice()
 if(part==='A_PolishedEdge'&&v.mark.name===part&&point[2]<0)point[2]=-3.86867+v.crown+v.stand+v.bow*.59
 point[0]-=mid.x;point[1]-=mid.y;point[2]-=mid.z
 wear.apply({...v,print:part===v.mark.name?v.print:0,marks:{core:point}},'core')
 wear.u.marksForm.value.w=198*v.sizing
}
// The original studio shader expects mm in its sample field. Each moving part
// keeps local coordinates for scratches and oil even when it leaves the assembly.
function clearShell(o){
 const {mid,box}=dimensions(o)
 const recipe=plastic({marks:true,box})
 const m=recipe.mat,hook=m.onBeforeCompile
 let uniforms
 m.name='PMMA / '+o.name
 m.envMapIntensity=.86
 m.onBeforeCompile=s=>{
   hook(s)
   uniforms=s.uniforms
   s.uniforms.partCentre={value:mid}
   s.uniforms.skinMM.value=.001
   s.vertexShader='uniform vec3 partCentre;\n'+replace(s.vertexShader,/skinPos = position;/,'skinPos=position*1000.-partCentre;')
   s.fragmentShader=replace(s.fragmentShader,'outgoingLight*=1.-(lineMask+.18*rim)*(.58+.39*skinTint);','outgoingLight*=1.-(lineMask+.12*rim)*(.52+.34*skinTint);')
 }
 m.customProgramCacheKey=()=>'SPACE-resin'
 function set(v){
   const p=v.mark.point.slice()
   for(let i=0;i<3;i++)p[i]-=mid.getComponent(i)
   recipe.apply(v.finish,v,'core',{...v,print:o.name===v.mark.name?v.print:0,marks:{core:p}})
   m.transmission=v.transmission*(1-.77*v.haze)
   m.thickness=.001*v.wall;m.attenuationDistance=.012
   m.color.set(0xffffff).lerp(new T.Color(0xdfe5e7),v.haze)
   m.envMapIntensity=.94
   if(uniforms)uniforms.marksForm.value.w=198*v.sizing
 }
 return {m,set}
}
function surface(o,kind){
 const {mid}=dimensions(o),wear=makeWear()
 const lens=kind==='LensCrystal',metal=['Alloy','FrostMetal','Rim','Brushed','Enamel'].includes(kind)
 const m=new T.MeshPhysicalMaterial({color:metal?0xe1e2e3:0xffffff,
    transparent:!metal,depthWrite:metal,roughness:.17,clearcoat:.25,clearcoatRoughness:.097,
    side:T.FrontSide,metalness:metal?.75:0,envMapIntensity:1.05})
 m.name='Tactile / '+kind
 const ctrl={value:new T.Vector3()}
 workMat(m,lens?'cover':metal?'alloy':'lightPlastic',s=>{
    Object.assign(s.uniforms,wear.u,{partCentre:{value:mid},controls:ctrl})
    s.vertexShader=coords+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nskinPos=1000.*position-partCentre;skinNorm=normal;')
    const tail=lens?`
      float rim=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),1.7);
      float edge=smoothstep(.0009,.18,1.-abs(normalize(skinNorm).z));
      float gloss=controls.y;
      vec3 ret=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec2 relative=skinPos.xy/vec2(143.2,82.65);
      float lay=ret.x-.4*ret.y+.25*relative.y-.15*relative.x;
      float key=.38*exp(-pow(abs(lay+.88)*4.,2.))+.45*exp(-pow(abs(ret.x+.13*relative.y-.58)*5.8,2.));
      float smoothEdge=1.-smoothstep(.025,.41,abs(relative.x+.62*relative.y+ret.y+1.12));
      float broad=key+.18*smoothEdge+.12*max(relative.y,0.);
      diffuseColor.a=clamp(.016+gloss*(.117+.405*rim+.42*broad)+edge*.29+wearOil*.62+wearCuts*.40,0.,.95);
      outgoingLight=vec3(dot(outgoingLight,vec3(.2126,.7152,.0722)))*(.87+gloss*.51)+vec3(.22*broad);
      float slope=1.-max(0.,normalize(skinNorm).z);
      float shoulder=smoothstep(.001,.24,slope);
      float reflection=.08+.92*pow(max(0.,dot(ret,normalize(vec3(-.60,.64,.36)))),4.);
      float band=smoothstep(.014,.22,slope)*(1.-smoothstep(.27,.8,slope));
      vec3 glass=vec3(.065+.035*ret.y+.46*reflection*band+.10*gloss);
      outgoingLight=mix(outgoingLight,glass,shoulder*.85);
      outgoingLight+=vec3(.62*wearCuts+.13*wearOil)+vec3(gloss*1.1*pow(max(0.,1.-abs(slope-.093)*9.),4.)*smoothstep(-.55,.24,ret.y));
      diffuseColor.a=max(diffuseColor.a,clamp(.78*shoulder+.28*band,0.,.96));
    `:metal?`
      float grain=fract(sin(dot(floor(skinUV*vec2(2.,29.)),vec2(55.23,91.3)))*2833.21);
      outgoingLight*=1.+(grain-.5)*controls.z*.052;
      if(controls.x>.5){
         float depth=1.-abs(normalize(skinNorm).z);
         float grain2=fract(52.982*fract(dot(floor(skinUV*10.),vec2(.06711,.005837))));
         outgoingLight*=1.+(grain2-.5)*.18*controls.z-.28*depth;
         outgoingLight+=vec3(.17*pow(max(0.,1.-abs(depth-.22)*4.),2.));
      }
    `:`
      float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),1.75);
      diffuseColor.a=clamp(diffuseColor.a+rim*.49+wearOil*.48+wearCuts*.49,0.,.984);
      outgoingLight=mix(outgoingLight,vec3(.21,.28,.34),rim*.69);
    `
    s.fragmentShader=coords+marksDecl+'uniform vec3 controls;\n'+s.fragmentShader
     .replace('#include <lights_physical_fragment>',projected+marksRelief+'\n#include <lights_physical_fragment>\nmaterial.clearcoatRoughness=clamp(material.clearcoatRoughness+.39*wearCuts+.26*wearOil,0.,1.);')
     .replace('#include <opaque_fragment>',marksFinish+tail+'\n#include <opaque_fragment>')
 })
 function set(v){
    finishWear(wear,o.name,mid,v);ctrl.value.set(kind==='Enamel'?1:0,v.gloss,kind==='Enamel'?v.ceramic:v.brush)
    if(metal){
        m.color.set(({Rim:0xf2f2f2,Brushed:0xcacaca,Alloy:0xe3e4e5,FrostMetal:0xd4d5d6,Enamel:0xf3f2ee})[kind])
        m.metalness=kind==='Enamel'?v.alloy*.32:v.alloy
        m.roughness=kind==='Rim'?.078+.53*(1-v.shine):kind==='FrostMetal'?Math.min(.97,v.brush+.095):Math.max(.046,v.brush)
        m.clearcoat=.033+.156*v.shine
        if(kind==='Enamel'){m.color.setHex(0xf6f5f1);m.roughness=.205+.41*v.ceramic;m.clearcoat=.41-.31*v.ceramic;m.clearcoatRoughness=.16+.25*v.ceramic}
    }else if(lens){
        m.clearcoat=.01+.98*v.gloss;m.roughness=.038+.114*v.veil;m.envMapIntensity=.72+v.gloss*.46
    }else{
        m.color.set(kind==='VR_Acrylic'?0xcfdce4:0xe6edf0)
        m.opacity=1-(kind==='VR_Acrylic'?v.sleeve:kind==='VR_Rail'?v.sleeve*.84:kind==='VP_Optic'?v.door:kind==='VP_Lens'?v.door*.87:v.tray)
        m.roughness=.055+v.roughness*.54;m.clearcoat=.01+v.coat*.92
    }
 }
 return {m,set}
}
function vinyl(o) {
 const m=o.material.clone(),color=m.color.clone(),isBody=o.name.startsWith('VD_Press'),edge=o.name.startsWith('VD_Rim')
 m.transparent=true;m.depthWrite=false;m.side=T.FrontSide
 const depth={value:.4}
 if(isBody)workMat(m,'optical-vinyl',s=>{
   s.uniforms.dialGroove=depth
   s.vertexShader='varying vec3 pDisc;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npDisc=position;')
   s.fragmentShader='varying vec3 pDisc;uniform float dialGroove;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
     float r=length(pDisc.yz);float a=atan(pDisc.z,pDisc.y);
     float pick=dialGroove*(.13+.43*pow(abs(cos(a-1.16)),7.));
     float fine=1.-smoothstep(.00005,.00025,fwidth(r));
     float track=sin(r*14400.)*fine*.19;
     outgoingLight=outgoingLight*(.75+pick+track*dialGroove)+pick*.24;
     #include <opaque_fragment>`)
 })
 return {m,set(v){
    m.opacity=isBody?1-v.dye:edge?Math.min(.99,.25+(1-v.dye)*1.16):v.groove*.55
    if(isBody||edge)m.color.copy(color).lerp(new T.Color(0xffffff),(1-v.saturation)*.86)
    depth.value=v.groove
 }}
}
function arc(o,cover){
 const g=o.geometry,attr=g.attributes.position,norm=g.attributes.normal,src=attr.array.slice(),baseN=norm.array.slice()
 if(!g.boundingBox)g.computeBoundingBox()
 const c=g.boundingBox.getCenter(new V()),cw=cover.widthMM/2-cover.radiusMM,ch=cover.heightMM/2-cover.radiusMM
 const d=new Float32Array(src.length),zd=new Float32Array(src.length)
 const isLens=o.name==='A_PolishedEdge',roll=cover.rollMM[1],bow=cover.riseMM
 for(let i=0;i<src.length;i+=3){
    const x=(src[i]-c.x)*1000,y=(src[i+1]-c.y)*1000
    const depth=1000*(g.boundingBox.max.z-src[i+2])
    const u=isLens&&depth<bow?Math.sqrt(Math.max(0,depth/bow)):1
    const ax=Math.max(0,Math.abs(x)-cw*u),ay=Math.max(0,Math.abs(y)-ch*u)
    if(o.name==='A_GlassCarrier'&&(Math.abs(x)>144.67||Math.abs(y)>83.79))continue
    const h=Math.hypot(ax,ay)
    if(h>1.e-4&&Math.abs(x)>cw*u-.008&&Math.abs(y)>ch*u-.008){
      d[i]=Math.sign(x)*(ax/h-1)*u*.001;d[i+1]=Math.sign(y)*(ay/h-1)*u*.001
    }
    if(isLens){
       zd[i]=.001*T.MathUtils.clamp((cover.thicknessMM-depth-.34)/(cover.thicknessMM-bow-roll-.34),0,1)
       zd[i+1]=.001*T.MathUtils.clamp((bow+roll-depth)/roll,0,1)
       zd[i+2]=.001*T.MathUtils.clamp((bow-depth)/bow,0,1)
    }
 }
 let last=''
 return v=>{
    const key=v.radius+' '+v.crown+' '+v.stand+' '+v.bow
    if(last===key)return
    last=key
    for(let i=0;i<src.length;i+=3){
       attr.array[i]=src[i]+d[i]*(v.radius-cover.radiusMM);attr.array[i+1]=src[i+1]+d[i+1]*(v.radius-cover.radiusMM)
       attr.array[i+2]=src[i+2]+zd[i]*(v.stand-cover.shoulderMM)+zd[i+1]*(v.crown-roll)+zd[i+2]*(v.bow-bow)
       if(isLens&&zd[i+1]>.0000001){
          const s=zd[i+2]>0?v.bow/bow:v.crown/roll
          const x=baseN[i]*s,y=baseN[i+1]*s,z=baseN[i+2],k=1/Math.max(1e-8,Math.hypot(x,y,z))
          norm.array[i]=x*k;norm.array[i+1]=y*k;norm.array[i+2]=z*k
       }
    }
    if(isLens)norm.needsUpdate=true
    attr.needsUpdate=true;g.computeBoundingBox();g.computeBoundingSphere()
 }
}

export function style(root,spec){
 const params=[],curves=[]
 const white=new T.MeshBasicMaterial({color:0xffffff,toneMapped:false})
 const adjustable=new Set()
 let base=0
 root.traverse(o=>{
   if(!o.isMesh)return
   const n=o.name,m=o.material,k=m.name

   if(/^A_(GlassCarrier|EdgeReflector|Glint|LightTrap|PolishedEdge|Frit|InnerEtch|BlackGlass|CircuitPlane)$/.test(n))curves.push(arc(o,spec.core.cover))
   if(k==='ControlOrange'||k==='VP_EjectOrange'){
      const accent=new T.MeshPhysicalMaterial({color:0xff702e,roughness:.37,metalness:.17,clearcoat:.23,clearcoatRoughness:.27,envMapIntensity:.88})
      o.material=accent
      params.push(v=>{accent.roughness=.23+.28*v.brush;accent.metalness=.12+.15*v.alloy})
      return
   }
   if(k==='White_LED'){o.material=white;return}
   if(k==='VP_Dim'){o.visible=false;return}
   if(/^(VP_Display_[LR])$/.test(n)){o.material=new T.MeshBasicMaterial({color:0x050607,toneMapped:false});return}
   if(k==='Clear'&&!n.startsWith('Carry_')){
      const a=clearShell(o);o.material=a.m;params.push(a.set);adjustable.add(n)
   }else if(k==='LensCrystal'||['VR_Acrylic','VR_Rail','VP_Optic','VP_Lens','Clear'].includes(k)||
        (n==='S_Porcelain'||n==='S_OpenGrille'||/^(K_DialFace|K_KnobFace|K_Grip|VP_Platter|A_Casting)$/.test(n))){
      const a=surface(o,n==='S_OpenGrille'?'Enamel':k)
      o.material=a.m;params.push(a.set);adjustable.add(n)
      if(k==='LensCrystal')o.renderOrder=10
   }else if(/^S_(Bass|Treble)(Ring|Dress)$/.test(n)||n==='S_BaffleBoard'){
      const plate=n==='S_BaffleBoard',inner=m.clone()
      o.material=inner;inner.envMapIntensity=plate?.76:.67
      inner.color.multiplyScalar(plate?.87:.82)
      inner.roughness=Math.max(.38,inner.roughness)
      if(plate)workMat(inner,'speaker-local-contact',shader=>{
        shader.vertexShader='varying vec2 seatCoord;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nseatCoord=position.xy;')
        shader.fragmentShader='varying vec2 seatCoord;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
          float bassSeat=abs(length(seatCoord-vec2(.20810,.084783))-.05817);
          float highSeat=abs(length(seatCoord-vec2(.140426,.137113))-.02732);
          outgoingLight*=1.-.23*exp(-min(bassSeat,highSeat)*232.);
          #include <opaque_fragment>`)
      })
   }else if(k==='OpticGround'){

      const ground=new T.MeshStandardMaterial({roughness:.47,metalness:.04})
      o.material=ground
      params.push(v=>{ground.color.setScalar(.009+.49*v.black**2.11);ground.roughness=.19+v.veil*.63})
   }else if(k==='Etch'){
      // Direction-independent white scatter. The dot shader supplies the local light falloff.
      const veil=new T.MeshBasicMaterial({color:0xebecea,toneMapped:false,transparent:true,depthWrite:false})
      o.material=veil;o.renderOrder=7;params.push(v=>{veil.opacity=.31*v.veil+.012})
   }else if(n.startsWith('VD_')&&/^(VD_Press_|VD_Rim_|VD_Runouts_)/.test(n)){
      const a=vinyl(o);o.material=a.m;params.push(a.set)
   }else if(['Alloy','FrostMetal','Brushed','Rim'].includes(k)){
      const r=m.roughness
      if(!m.userData.regulated){
        m.userData.regulated=true
        params.push(v=>{m.roughness=k==='Rim'?.095+(1-v.shine)*.52:Math.max(.04,Math.min(1,r-.36+v.brush));m.metalness=v.alloy})
      }
   }else if(m.transparent)m.depthWrite=false
   base++
 })
 return {adjustable,apply(v){for(const set of curves)set(v);for(const set of params)set(v)}}
}
