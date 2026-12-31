import * as T from 'three'
import {unzlibSync} from 'three/addons/libs/fflate.module.js'
import film from './origin.mjs'

const {degToRad:rad,clamp}=T.MathUtils
const V=T.Vector3
const deckY=.38086275
const base=[.2621,deckY,-.0925]
const size=.0556/(film.bounds[1][1]-film.bounds[0][1])
const pivot=key=>new V(...film.pivots[key])

// Synchronous, offline. Read only the articulated surfaces of the film puppet.
// Each part uses planar position deltas, normals, sRGB colours and triangle deltas.
function readParts(){
 const s=atob(film.mesh),packed=new Uint8Array(s.length)
 for(let i=0;i<s.length;i++)packed[i]=s.charCodeAt(i)
 const data=unzlibSync(packed)
 const byte=new Int8Array(data.buffer,data.byteOffset,data.length)
 const word=new Int16Array(data.buffer,data.byteOffset,data.length>>1)
 const palette=new Float32Array(256)
 for(let i=0;i<256;i++)palette[i]=new T.Color().setRGB(i/255,0,0,T.SRGBColorSpace).r
 let t=0
 const groups={}
 for(const [key,n,faces] of film.parts){
    const g=new T.BufferGeometry(),p=new Float32Array(n*3),rgb=new Float32Array(n*3),nor=new Int8Array(n*3)
    const tri=new Uint16Array(faces*3)
    for(let j=0;j<3;j++){
       let v=0
       for(let i=j;i<p.length;i+=3){
          v=(v+word[t>>1])<<16>>16;t+=2
          p[i]=v*.00001
       }
    }
    for(let j=0;j<3;j++)for(let i=j;i<p.length;i+=3)nor[i]=byte[t++]
    for(let j=0;j<3;j++)for(let i=j;i<p.length;i+=3)rgb[i]=palette[data[t++]]
    for(let i=0,v=0;i<tri.length;i++,t+=2)tri[i]=v=(v+word[t>>1])&65535
    g.setIndex(new T.BufferAttribute(tri,1))
    g.setAttribute('position',new T.BufferAttribute(p,3))
    g.setAttribute('normal',new T.BufferAttribute(nor,3,true))
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    groups[key]=g
 }
 return groups
}

// Keep the film's baked grain and crevice shading. Subpixel texture is filtered
// away when the player is seen as a whole so the leaf bed does not shimmer.
function surface(name,roughness,green=false){
 const m=new T.MeshStandardMaterial({name,roughness,vertexColors:true,envMapIntensity:.78})
 m.onBeforeCompile=shader=>{
   const varying='varying vec3 banyanLocal;\n'
   shader.vertexShader=varying+shader.vertexShader.replace('#include <begin_vertex>',
     '#include <begin_vertex>\n banyanLocal=position;')
   const shade=green?
   'vec3 v=banyanLocal*292.; float amount=.69;':
   'vec3 v=banyanLocal*vec3(163.,58.,154.); float amount=.40;'
   shader.fragmentShader=varying+`
     float fleck(vec3 p){
        p=fract(p*vec3(.1031,.11369,.13787));
        p+=dot(p,p.yzx+19.19);
        return fract((p.x+p.y)*p.z);
     }
     float bark(vec3 p){
        vec3 k=floor(p),t=fract(p);
        t=t*t*(3.-2.*t);
        vec2 u=mix(vec2(fleck(k),fleck(k+vec3(0,1,0))),
                   vec2(fleck(k+vec3(1,0,0)),fleck(k+vec3(1,1,0))),t.x);
        k.z+=1.;
        vec2 w=mix(vec2(fleck(k),fleck(k+vec3(0,1,0))),
                   vec2(fleck(k+vec3(1,0,0)),fleck(k+vec3(1,1,0))),t.x);
        return mix(mix(u.x,u.y,t.y),mix(w.x,w.y,t.y),t.z)-.5;
     }
   `+shader.fragmentShader.replace('#include <color_fragment>',`
       #include <color_fragment>
       ${shade}
       float lod=length(fwidth(v));
       float cell=bark(v)*(1.-smoothstep(.35,2.7,lod))+.48*bark(v*2.6)*(1.-smoothstep(.18,.86,lod));
       diffuseColor.rgb*=1.+amount*cell;
   `).replace('#include <opaque_fragment>',`
       vec3 nWorld=inverseTransformDirection(normal,viewMatrix);
       float keyLight=max(0.,dot(nWorld,normalize(vec3(-.38,.77,.58))));
       float edge=pow(clamp(1.-dot(normal,normalize(vViewPosition)),0.,1.),2.);
       float backlight=max(0.,dot(nWorld,normalize(vec3(.55,.78,-.78))));
       outgoingLight*=vec3(.66,.61,.58)+keyLight*vec3(.51,.47,.44);
       outgoingLight+=edge*backlight*vec3(.165,.100,.038);
       #include <opaque_fragment>
   `)
 }
 m.customProgramCacheKey=()=>green?'banyan-crown':'banyan-wood'
 return m
}

function contact(){
 const m=new T.ShaderMaterial({
    name:'Banyan | foot contact',transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`varying vec2 pos;
    void main(){pos=vec2(position.x,-position.y);
       gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:`varying vec2 pos;
    float spot(vec2 p,vec2 r){p/=r;return exp(-dot(p,p));}
    void main(){
       vec2 q=vec2(abs(pos.x),pos.y);
       float alpha=.35*spot(pos-vec2(-.009,-.006),vec2(.088,.060))
                  +.48*spot(pos-vec2(0.,.005),vec2(.051,.039))
                  +1.38*spot(q-vec2(.035,.040),vec2(.014,.016))
                  +1.05*spot(q-vec2(.047,-.018),vec2(.016,.018));
       float edge=1.-smoothstep(.78,1.,length(pos/vec2(.124,.097)));
       gl_FragColor=vec4(.077,.046,.027,edge*(1.-exp(-alpha)));
    }`
 })
 const imprint=new T.Mesh(new T.PlaneGeometry(.248,.194),m)
 imprint.name='Banyan | cast shadow'
 imprint.position.y=.00019;imprint.rotation.x=-Math.PI/2
 imprint.renderOrder=4
 imprint.raycast=()=>{}
 return imprint
}

export function bindBanyan(a){
 const root=new T.Group()
 root.name='Banyan'
 root.position.set(...base)
 root.rotation.y=rad(23)
 root.scale.setScalar(size)
 const mount=a.chosen?.('SPACE_Tree')??a.root??a.scene
 mount.add(root)
 root.add(contact())
 const wood=surface('Banyan | chestnut',.64)
 const canopy=surface('Banyan | evergreen',.86,true)
 const leaf=new T.MeshStandardMaterial({name:'Banyan | loose spring leaves',roughness:.73,vertexColors:true,side:T.DoubleSide,envMapIntensity:.67})
 const hollow=new T.MeshBasicMaterial({name:'Banyan | hollow',vertexColors:true,toneMapped:false})
 const amber=new T.MeshBasicMaterial({name:'Banyan | amber',vertexColors:true,toneMapped:false})
 const mats={gaze:amber,hollow,canopy,blades:leaf,dust:leaf,sprouts:leaf,bud:leaf}
 const anchor=new V(0,.022,0)
 function joint(name,point,parent,origin){
    const node=new T.Group()
    node.name='Banyan | '+name
    node.position.copy(point).sub(origin)
    parent.add(node)
    return node
 }
 const zero=new V(),body=joint('breath',anchor,root,zero)
 const crown=joint('balance',pivot('canopy'),body,anchor)
 const keys={roots:[root,zero],wood:[body,anchor],hollow:[body,anchor],
    canopy:[crown,pivot('canopy')],sprouts:[crown,pivot('canopy')],blades:[crown,pivot('canopy')],dust:[crown,pivot('canopy')]}
 const parts=readParts(),meshes={},pick=[]
 for(const [key,g] of Object.entries(parts)){
   const [parent,origin]=keys[key]??(key==='bud'?[crown,pivot('canopy')]:[body,anchor])
   const centre=keys[key]?origin:pivot(key)
   g.translate(-centre.x,-centre.y,-centre.z)
   const mesh=new T.Mesh(g,mats[key]??wood)
   mesh.position.copy(centre).sub(origin)
   mesh.name='Banyan | '+key
   parent.add(mesh);meshes[key]=mesh
   if(key!=='dust')pick.push(mesh)
 }
 meshes.roots.position.y=.00003
 const {gaze,bud,waveL,waveR}=meshes
 let over=false,down=false,lift=0,squeeze=0,elapsed=1,dirty=true
 const reduced=!!a.reduced
 function pose(){
   const t=elapsed,h=reduced?0:lift,p=reduced?0:squeeze
   const wave=Math.sin(Math.PI*t)**2*Math.sin(4*Math.PI*t)
   const blink=1-Math.min(1,Math.abs(t-.18)/.078)
   body.rotation.set(rad(-8.5-4.4*h+7*p),rad(1.5*h),rad(1.8*h-1.15*p))
   body.scale.set(1+.028*p,1+.026*h-.083*p,1+.028*p)
   crown.rotation.set(rad(3+1.4*h),0,rad(-1.45*h+wave*1.75))
   waveR.rotation.z=rad(17*h+wave*14-7*p)
   waveL.rotation.z=rad(-4.2*h+5*p)
   bud.rotation.z=rad(6*h+8.5*wave-3*p)
   gaze.scale.set(1+.054*h,Math.max(.11,1+.073*h-.81*blink-.17*p),1)
   gaze.position.y=film.pivots.gaze[1]-anchor.y+.0027*h
   amber.color.setRGB(1,1+.16*lift-.08*squeeze,1+.27*lift)
   root.updateWorldMatrix(true,true)
 }
 function toggle(isHover,on){
    on=!!on
    if(isHover){
       if(on===over)return
       over=on
       elapsed=on&&!reduced?0:1
    }else{
       if(on===down)return
       down=on
    }
    dirty=true
    a.invalidate()
 }
 function tick(dt){
    if(!dirty)return false
    const step=clamp(dt,0,.1)
    const towards=(x,y,k)=>{
        const next=reduced?y:T.MathUtils.damp(x,y,k,step)
        return Math.abs(next-y)<.0007?y:next
    }
    lift=towards(lift,+over,15)
    squeeze=towards(squeeze,+down,down?33:19)
    elapsed=Math.min(1,elapsed+step/1.07)
    pose()
    dirty=elapsed<1||lift!==+over||squeeze!==+down
    return true
 }
 const collisions=[]
 function hit(raycaster){
    for(let obj=root;obj;obj=obj.parent)if(!obj.visible)return null
    collisions.length=0
    raycaster.intersectObjects(pick,false,collisions)
    if(!collisions.length)raycaster.intersectObject(meshes.dust,false,collisions)
    return collisions.length?{id:'banyan',d:collisions[0].distance}:null
 }
 pose()
 return {root,hit,hover:on=>toggle(true,on),press:on=>toggle(false,on),tick}
}
