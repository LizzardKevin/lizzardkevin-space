import * as T from 'three'

// Each instance starts as a tile of the original plane, including its partial
// reveal. The tiles share edges until release, then curl away in local XYZ.
const vertexShader=`
 uniform vec2 grid,origin;
 uniform float height;
 uniform float progress;
 varying vec2 sampleUV;
 varying float fade;
 vec3 hash(vec2 id){
    vec3 v=fract(id.xyx*vec3(.1031,.1030,.0973));
    v+=dot(v,v.yzx+33.33);
    return fract((v.xxy+v.yzz)*v.zyx);
 }
 void main(){
    float k=float(gl_InstanceID);
    vec2 id=vec2(mod(k,grid.x),floor(k/grid.x));
    vec2 tile=(id+.5)/grid;
    vec3 r=hash(id),s=hash(id+27.34);
    float start=.22*tile.x+.12*r.x+.033*(1.-tile.y);
    float t=clamp((progress-start)/(.39+.23*s.z),0.,1.);
    fade=1.-smoothstep(.29,1.,t);
    vec2 corner=position.xy;
    sampleUV=tile+corner/grid;
    vec2 letter=origin+vec2(1.,height)*tile;
    float phase=6.283*s.y+3.8*t;
    float wind=t*(.64+.36*t);
    vec3 air=vec3(.14+.28*(r.y-.5),.08+.29*r.z,.32*(s.x-.5));
    vec3 curl=vec3(sin(phase),cos(phase)*.7,cos(phase*.86))*(.048*t);
    vec3 p=vec3(letter,0.)+wind*air+curl;
    float roll=(r.y-.5)*8.*t;
    vec2 rot=vec2(cos(roll),sin(roll));
    vec2 offset=mat2(rot,vec2(-rot.y,rot.x))*corner;
    p.xy+=offset*(1.-t*(.21+.53*r.x))*vec2(1.,height)/grid;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
 }`
const fragmentShader=`
 uniform sampler2D writing;
 uniform vec3 inkColor;
 uniform float reveal;
 uniform bool outlined;
 varying vec2 sampleUV;
 varying float fade;
 void main(){
    vec4 ink=texture2D(writing,sampleUV,outlined?0.:-.55);
    if(!outlined)ink.a=smoothstep(.08,.91,ink.a);
    ink.a*=fade*(1.-smoothstep(reveal-.038,reveal+(outlined?.015:0.),sampleUV.x));
    gl_FragColor=vec4(inkColor,ink.a);
    #include <colorspace_fragment>
 }`

export function memoryDust(a,text,reveal,outlined=false){
 const {height}=text.geometry.parameters
 const cols=outlined?92:122
 const grid=new T.Vector2(cols,Math.round(cols*height))
 const geometry=new T.InstancedBufferGeometry()
 geometry.setAttribute('position',new T.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],3))
 geometry.setIndex([0,1,2,0,2,3])
 geometry.instanceCount=grid.x*grid.y
 const layers=[]
 function layer(){
    const uniforms={writing:{value:text.material.map},inkColor:{value:text.material.color.clone()},grid:{value:grid},origin:{value:new T.Vector2(text.geometry.attributes.position.getX(0),-height/2)},height:{value:height},
       progress:{value:0},reveal:{value:0},outlined:{value:outlined}}
    const mat=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
       transparent:true,depthTest:false,depthWrite:false,toneMapped:false})
    const mesh=new T.Mesh(geometry,mat)
    mesh.name=text.name+'_Dust'
    mesh.raycast=()=>{}
    mesh.frustumCulled=false
    mesh.renderOrder=text.renderOrder-1
    a.root.add(mesh)
    layers.push(mesh)
    return mesh
 }
 function release(){
    if(a.reduced||reveal.value<.01)return
    // Reopening doesn't reset the previous flight. Keep at most two in flight.
    let mesh=layers.find(m=>!m.visible)
    if(!mesh)mesh=layers.length<2?layer():layers.reduce((l,r)=>l.userData.start<r.userData.start?l:r)
    mesh.position.copy(text.position)
    mesh.quaternion.copy(text.quaternion)
    mesh.scale.copy(text.scale)
    mesh.material.uniforms.reveal.value=reveal.value
    mesh.material.uniforms.inkColor.value.copy(text.material.color)
    mesh.material.uniforms.progress.value=0
    mesh.userData.start=performance.now()
    mesh.visible=true
 }
 function tick(now){
    let active=false
    for(const m of layers)if(m.visible){
       now??=performance.now()
       const p=Math.max(0,(now-m.userData.start)/920)
       m.material.uniforms.progress.value=p
       m.visible=p<1
       active=true
    }
    return active
 }
 function clear(){
    for(const m of layers)if(m.visible){m.visible=false;a.invalidate()}
 }
 function dispose(){
    for(const m of layers){m.removeFromParent();m.material.dispose()}
    geometry.dispose()
 }
 return {release,tick,clear,dispose}
}
