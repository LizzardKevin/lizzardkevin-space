import * as T from 'three'

// Sampled from the label printer's LizzardKevin Chroma field at t=.2.
// Keep the swatches here so opening a log needs no second WebGL context.
const inks=[0xaf8dc3,0xa570c0,0x84b78d,0x5cac9c,0x224d53,0x69aee1,0x5b50c1,
  0x5d43b5,0x7d3c7c,0x6dd1b7,0xb272b1,0x3778b2,0x844186,0x3489c2,0x445ab9]
const count=1800

const release=`
 uniform vec4 layer;
 uniform float cellSize;
 float leave(vec3 p){
    vec3 cell=floor(p*cellSize);
    vec3 v=fract(cell*vec3(.1031,.11369,.13787));
    v+=dot(v,v.yzx+19.19);
    float r=fract((v.x+v.y)*v.z);
    return .38*(.86*clamp(dot(vec4(p,1.),layer),0.,1.)+.14*r);
 }`

// Keep source shaders (including the banyan's baked grain), maps and shared
// materials intact. Only use cutaway copies during the moving edge of the peel.
function cutaway(original,uniforms){
 const copy=original.clone()
 copy.customProgramCacheKey=()=>original.customProgramCacheKey()+'|archive-peel'
 copy.onBeforeCompile=(shader,renderer)=>{
    original.onBeforeCompile.call(copy,shader,renderer)
    Object.assign(shader.uniforms,uniforms)
    const main=/void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/
    shader.vertexShader='uniform mat4 fromWorld; varying vec3 archivePos;\n'+
       shader.vertexShader.replace(main,'$&\narchivePos=(fromWorld*modelMatrix*vec4(position,1.)).xyz;')
    shader.fragmentShader=release+`
       uniform float progress;
       varying vec3 archivePos;
    `+shader.fragmentShader.replace(main,`$&
       float untilRelease=leave(archivePos)-progress;
       if(untilRelease<=0.)discard;
       if(untilRelease<.008&&${!original.transparent}){
          gl_FragColor=vec4(mix(vec3(.42,.82,.72),vec3(.60,.44,.82),untilRelease*125.),1.);
          return;
       }`)
 }
 return copy
}

// One stratified pass over triangle area. Store local coordinates so an orbit,
// a moved source, and a non-unit parent scale all remain live during flight.
function sample(parts,uniforms,random){
 const {fromWorld,layer,cellSize}=uniforms
 const x=new T.Vector3(),y=new T.Vector3(),z=new T.Vector3(),box=new T.Box3()
 const sources=[]
 let area=0
 for(const {mesh} of parts){
    if(/shadow|foot contact/i.test(mesh.name+' '+mesh.material.name))continue
    const {index,attributes:{position}}=mesh.geometry
    const local=new T.Matrix4().multiplyMatrices(fromWorld.value,mesh.matrixWorld)
    const n=(index||position).count
    const ends=new Float32Array(n/3)
    const read=(v,i)=>v.fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(local)
    for(let i=0;i<n;i+=3){
       read(x,i);read(y,i+1);read(z,i+2)
       box.expandByPoint(x).expandByPoint(y).expandByPoint(z)
       area+=y.sub(x).cross(z.sub(x)).length()
       ends[i/3]=area
    }
    sources.push({ends,read})
 }
 const size=box.getSize(x)
 const axis=new T.Vector3(-.38,-1,.62)
 const span=size.dot(new T.Vector3(.38,1,.62))
 axis.divideScalar(span)
 layer.value.set(axis.x,axis.y,axis.z,.5-box.getCenter(y).dot(axis))
 cellSize.value=46/Math.max(size.x,size.y,size.z)
 const start=new Float32Array(count*3)
 let group=0,face=0
 for(let i=0;i<count;i++){
    const key=(i+random())*area/count
    while(group<sources.length-1&&sources[group].ends.at(-1)<key){group++;face=0}
    const {ends,read}=sources[group]
    while(face<ends.length-1&&ends[face]<key)face++
    const f=face*3,r=Math.sqrt(random()),s=random()
    read(x,f).multiplyScalar(1-r).addScaledVector(read(y,f+1),r*(1-s))
       .addScaledVector(read(z,f+2),r*s).toArray(start,i*3)
 }
 return start
}

const flight=`
 attribute vec3 launch,ink;
 attribute vec2 destination;
 attribute vec3 style;
 uniform mat4 toWorld,screen;
 uniform float progress,ratio;
 uniform vec2 viewport;
 varying vec4 pigment;
 varying vec2 coord;
 varying float trail;
 ${release}
 void main(){
    float begin=leave(launch),end=.48+.52*(1.-destination.y);
    if(progress<=begin||progress>=end){
       gl_Position=vec4(2.,2.,2.,1.);
       return;
    }
    float u=min(1.,(progress-begin)/(end-.044-begin));
    vec3 start=(viewMatrix*toWorld*vec4(launch,1.)).xyz;
    vec3 target=(viewMatrix*screen*vec4(destination-.5,0.,1.)).xyz;
    float phase=3.141593*u;
    float q=sin(phase)*(1.-u*u),angle=style.x+4.8*u;
    float c=cos(angle),s=sin(angle);
    float reach=style.y*min(length(screen[0].xyz),length(screen[1].xyz));
    vec3 curl=vec3(c,.73+.59*s,.63-.47*s)*reach;
    vec3 p=mix(start,target,u*u*(3.-2.*u))+q*curl;
    vec3 tangent=6.*u*(1.-u)*(target-start)+(3.141593*cos(phase)*(1.-u*u)-2.*u*sin(phase))*curl+
       4.8*q*reach*vec3(-s,.59*c,-.47*c);
    vec4 head=projectionMatrix*vec4(p,1.);
    vec4 velocity=projectionMatrix*vec4(tangent,0.);
    vec2 speed=(velocity.xy-head.xy/head.w*velocity.w)*(.5*viewport/head.w);
    float mag=length(speed);
    vec2 dir=mag>.001?speed/mag:vec2(1.,0.);
    float width=max(1.1,style.z*ratio*(1.+.34*q));
    trail=style.z>1.4?min(7.,.024*q*mag/width):0.;
    coord=position.xy*vec2(1.45+.5*trail,1.45)-vec2(.5*trail,0.);
    head.xy+=mat2(dir,vec2(-dir.y,dir.x))*coord*width*2./viewport*head.w;
    gl_Position=head;
    float alpha=smoothstep(0.,.016,progress-begin)*(1.-smoothstep(end-.018,end,progress));
    pigment=vec4(ink,alpha);
 }`

const paint=`
 varying vec4 pigment;
 varying vec2 coord;
 varying float trail;
 void main(){
    vec2 d=abs(coord);
    float core=1.-smoothstep(.32,.66,max(d.x,d.y));
    float tail=.37*(1.-smoothstep(.15,.43,d.y))*(1.-smoothstep(0.,max(.001,trail),d.x));
    float halo=.17*(1.-smoothstep(.5,1.45,max(d.x,d.y)));
    gl_FragColor=vec4(pigment.rgb,pigment.a*max(core,max(tail,halo)));
 }`

export function bindMotes(a,source,panel){
 const hidden=new T.MeshBasicMaterial({visible:false})
 const uniforms={progress:{value:0},layer:{value:new T.Vector4()},cellSize:{value:1},
    fromWorld:{value:new T.Matrix4()},toWorld:{value:source.matrixWorld},screen:{value:panel.matrixWorld},
    ratio:{value:1},viewport:{value:new T.Vector2()}}
 const copies=new Map(),parts=[]
 function clone(m){
    if(!copies.has(m))copies.set(m,cutaway(m,uniforms))
    return copies.get(m)
 }
 source.updateWorldMatrix(true,true)
 uniforms.fromWorld.value.copy(source.matrixWorld).invert()
 source.traverse(mesh=>{
    if(!mesh.isMesh)return
    const original=mesh.material
    parts.push({mesh,original,cut:Array.isArray(original)?original.map(clone):clone(original)})
 })
 let seed=733
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const geometry=new T.InstancedBufferGeometry()
 geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
 geometry.setIndex([0,1,2,0,2,3])
 geometry.instanceCount=count
 geometry.setAttribute('launch',new T.InstancedBufferAttribute(sample(parts,uniforms,random),3))
 const dest=new T.InstancedBufferAttribute(new Float32Array(count*2),2)
 const style=new T.InstancedBufferAttribute(new Float32Array(count*3),3)
 const ink=new T.InstancedBufferAttribute(new Uint8Array(count*3),3,true)
 for(let i=0;i<count;i++){
    style.setXYZ(i,random()*Math.PI*2,.045+.17*random(),.86+random()**3*1.9)
    const color=inks[Math.floor(random()*inks.length)]
    ink.array[3*i]=color>>16;ink.array[3*i+1]=color>>8;ink.array[3*i+2]=color
 }
 geometry.setAttribute('style',style)
 geometry.setAttribute('ink',ink)
 geometry.setAttribute('destination',dest)
 const material=new T.ShaderMaterial({uniforms,vertexShader:flight,fragmentShader:paint,
    transparent:true,depthWrite:false,toneMapped:false})
 const cloud=new T.Mesh(geometry,material)
 cloud.name=source.name+' | archive motes'
 cloud.visible=false;cloud.frustumCulled=false;cloud.renderOrder=92
 cloud.raycast=()=>{}
 a.scene.add(cloud)

 let last=Symbol(),stage=0
 function target(points){
    const n=(points?.length||0)>>1
    seed=733
    for(let i=0;i<count;i++){
       const j=2*Math.floor((i+random())*n/count)
       const at=(i*719)%count
       if(n)dest.setXY(at,points[j],points[j+1])
       else dest.setXY(at,.07+.86*random(),.04+.92*random())
    }
    dest.needsUpdate=true
    last=points
 }
 function swap(next){
    if(stage===next)return
    stage=next
    for(const {mesh,original,cut} of parts)mesh.material=next===0?original:next===1?cut:hidden
 }
 function set(progress,time,points){
    swap(progress<=0?0:progress<.38?1:2)
    cloud.visible=progress>0&&progress<1&&!a.reduced
    if(!cloud.visible&&stage!==1)return
    uniforms.progress.value=progress
    source.updateWorldMatrix(true,false)
    if(stage===1)uniforms.fromWorld.value.copy(source.matrixWorld).invert()
    if(!cloud.visible)return
    if(points!==last)target(points)
    panel.updateWorldMatrix(true,false)
    const [w,h]=a.size,dpr=a.renderer.getPixelRatio()
    uniforms.viewport.value.set(w*dpr,h*dpr)
    uniforms.ratio.value=dpr*T.MathUtils.clamp(Math.min(w,h)/725,.8,1.5)
 }
 // Submit the peel variants with the other scene programs. Waiting until
 // pointer-up would put a cold material link on the first frame of the pan.
 function prepare(batch){
    for(const {mesh,cut} of parts)batch.add(new T.Mesh(mesh.geometry,cut))
    batch.add(new T.Mesh(geometry,material))
 }
 function dispose(){
    swap(0)
    cloud.removeFromParent()
    geometry.dispose();material.dispose();hidden.dispose()
    for(const m of copies.values())m.dispose()
 }
 return {set,dispose,prepare}
}
