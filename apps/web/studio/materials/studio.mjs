import * as T from 'three'
function world(renderer) {
 const s=new T.Scene()
 s.background=new T.Color().setRGB(.093,.097,.105)
 function card(x,y,z,w,h,intensity,tone=0xfffbef,spin=0){
  const a=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(tone).multiplyScalar(intensity),side:T.DoubleSide}))
  a.position.set(x,y,z);a.lookAt(0,0,0);a.rotateZ(spin);s.add(a)
 }
 card(-2,4,3,6,3,3,0xfffefa,-.16)
 card(-4,1,-2,1.5,5,2.2,0xf4f6ff)
 card(-3.8,1,4.5,1.6,.46,4.8,0xfffdfa,-.25)
 card(0,3,-2,2,1,2.7)
 card(4,.2,1.6,1.3,5,1.65,0xfff7ee,.2)
 card(3.7,.1,-2,.7,5,2.85,0xf5f7ff)
 card(1,-5,-.4,12,11,.44,0xf2f4ff)
 card(-.33,-1.2,-4,8,.9,.77)
 const maker=new T.PMREMGenerator(renderer)
 const rt=maker.fromScene(s,.015,.08,24)
 maker.dispose()
 for(const child of s.children){child.geometry.dispose();child.material.dispose()}
 return rt
}
export function studio(scene,renderer) {
 const env=world(renderer)
 scene.environment=env.texture;scene.environmentIntensity=.85
 function key(x,y,z,lum,clr=0xfffefa){
  const lamp=new T.DirectionalLight(clr,lum);lamp.position.set(x,y,z);scene.add(lamp)
 }
 key(-.4,1,.8,.45,0xfffcf7);key(1,.5,.5,.63);key(.2,1,-.85,.5,0xe8eeff)
 const mat=new T.ShaderMaterial({
   transparent:true,depthWrite:false,
   vertexShader:`varying vec2 coord;void main(){
    coord=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
   }`,
   fragmentShader:`varying vec2 coord;
    float box(vec2 p, vec2 b,float r){
      vec2 q=abs(p)-b+vec2(r);
      return max(0.,length(max(q,0.))+min(max(q.x,q.y),0.)-r);
    }
    void main(){
      float d=box(coord,vec2(.144,.035),.011);
      float a=exp(-pow(d/.005,1.15))*.41;
      float d2=box(coord-vec2(.004,-.003),vec2(.145,.036),.016);
      a+=exp(-pow(d2/.021,1.35))*.17;
      float d3=box(coord-vec2(.028,-.010),vec2(.141,.029),.022);
      a+=exp(-pow(d3/.054,1.7))*.14;
      gl_FragColor=vec4(.042,.041,.045,min(.78,a));
    }`})
 const base=new T.Mesh(new T.PlaneGeometry(.9,.6),mat)
 base.rotation.x=-Math.PI/2;base.position.set(0,-.00018,-.043);base.renderOrder=-10;scene.add(base)
 return base
}
