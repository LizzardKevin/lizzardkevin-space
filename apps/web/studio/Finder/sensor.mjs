import * as T from 'three'

const {clamp,radToDeg}=T.MathUtils
const V=T.Vector3,Q=T.Quaternion
const back=new Q().setFromAxisAngle(new V(0,1,0),Math.PI)

// An ordinary lower-left render texture lands directly on the model's LCD UVs.
// Colour stays scene-linear until the main frame resolves through its display curve.
function panel(){
 const data={frame:null,light:0,focus:0,review:0,flash:0,curtain:0,flipped:0}
 const uniforms=Object.fromEntries(Object.entries(data).map(([k,value])=>[k,{value}]))
 const material=new T.ShaderMaterial({
   name:'A7 / LCD',uniforms,
   vertexShader:`
   varying vec2 st;
   void main(){
     st=uv;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
   fragmentShader:`
   varying vec2 st;
   uniform sampler2D frame;
   uniform float light,focus,review,flash,curtain,flipped;
   void main(){
     vec2 p=mix(st,1.-st,flipped);
     vec2 z=(p-.5)*vec2(1.5,1.);
     float pixel=clamp(fwidth(z.y),.001,.08);
     vec3 glass=vec3(.008,.010,.017)+vec3(.012,.011,.014)*pow(clamp(st.y*.74+st.x*.26,0.,1.),3.);
     vec3 c=texture2D(frame,p).rgb;
     c*=1.09-.135*dot(z,z);
     vec2 b=abs(z)-vec2(.081,.065);
     float corner=min(max(abs(b.x),abs(b.y+.012)-.012),max(abs(b.y),abs(b.x+.012)-.012));
     float aa=clamp(pixel*.65,.0006,.009);
     float edge=1.-smoothstep(.006-aa,.006+aa,corner);
     float reticle=1.-smoothstep(.0029-aa,.0029+aa,corner);
     vec3 ink=mix(vec3(1.72),vec3(.021,1.64,.18),focus);
     c=mix(c,vec3(.001),edge*(1.-review)*.66);
     c=mix(c,ink,reticle*(1.-review)*(.82+.18*focus));
     vec2 play=z-vec2(-.647,.405);
     float d=max(-.017-play.x,abs(play.y)-(.017-play.x)*.69);
     c=mix(c,vec3(.001),(1.-smoothstep(.003-aa,.003+aa,d))*review*.77);
     c=mix(c,vec3(2.),(1.-smoothstep(-aa,aa,d))*review);
     c=mix(c,vec3(.002),curtain);
     c=mix(c,vec3(3.3),flash);
     gl_FragColor=vec4(glass+mix(vec3(0.),max(c,vec3(0.)),light),1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
   }`
 })
 return {material,uniforms}
}

function film(width,type){
 const target=new T.WebGLRenderTarget(width,width*2/3,{
   type,minFilter:T.LinearFilter,magFilter:T.LinearFilter,
   colorSpace:T.LinearSRGBColorSpace,depthBuffer:true,stencilBuffer:false
 })
 target.texture.name='A7 / sensor'
 return target
}

export function sensor(a,root,nodes,shade){
 const {renderer,scene}=a
 const {sensor:[w,h]}=nodes.Sensor.userData.alpha
 const {focalLength:f}=nodes.EntrancePupil.userData.alpha
 const eye=new T.PerspectiveCamera(radToDeg(2*Math.atan(h/(2*f))),w/h,.007,12)
 eye.name='A7 / optical view'
 const {material,uniforms:u}=panel(),dark=nodes.Screen.material
 let power=false,review=false,request=false,frames=0,count=0,busy=false,primed=false
 let live=null,still=null,displayed=null,last=-Infinity,clock=0,blink=-1,light=0
 let refresh=false,pixels=768
 const hdr=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
 const precision=hdr?T.HalfFloatType:T.UnsignedByteType
 const pupil=new V(),tip=new V(),normal=new V(),fromScreen=new V()
 const q=new Q(),next=new Q(),prior=new V(),lastQ=new Q()
 const screenFrustum=new T.Frustum(),vp=new T.Matrix4()
 // Rendering to a linear target requires a separate program variant for each
 // material. Launch those compilations with the initial scene, before the first
 // pickup. Nothing is drawn or photographed while the power is off.
 function prime(){
   primed=true
   const previous=renderer.getRenderTarget()
   const face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel()
   const linear=new T.WebGLRenderTarget(1,1)
   try{
      // Also prepare both variants of the LCD itself (main colour pass and
      // the studio's transmission prepass), while it is still concealed.
      nodes.Screen.material=material
      renderer.compileAsync(nodes.Screen,a.camera,scene)
      renderer.setRenderTarget(linear)
      renderer.compileAsync(scene,eye)
   }finally{
      nodes.Screen.material=dark
      renderer.setRenderTarget(previous,face,level)
      linear.dispose()
   }
 }

 function sync(){
   nodes.EntrancePupil.getWorldPosition(pupil)
   nodes.OpticalAxis.getWorldPosition(tip)
   nodes.OpticalAxis.getWorldQuaternion(next)
   eye.quaternion.copy(next).multiply(back)
   eye.position.copy(pupil)
   // The part of the world inside the optical tube cannot be photographed.
   const near=tip.distanceTo(pupil)
   if(Math.abs(near-eye.near)>1e-6){eye.near=near;eye.updateProjectionMatrix()}
   eye.updateMatrixWorld()
 }
 function powerTo(on){
   if(power===on)return
   power=on
   review=request=false;blink=-1
   if(on)last=-Infinity
   else{nodes.Screen.material=dark;light=0}
   a.invalidate()
 }
 function shutter(){
   if(!power||request)return false
   request=true;review=false
   a.invalidate()
   return true
 }
 function playback(){
   if(!power||!still)return false
   review=!review;blink=-1
   if(!review)last=-Infinity
   a.invalidate()
   return true
 }
 function faceVisible(){
   nodes.Screen.getWorldQuaternion(q)
   normal.set(0,0,1).applyQuaternion(q)
   fromScreen.subVectors(a.camera.position,nodes.Screen.getWorldPosition(tip))
   if(fromScreen.dot(normal)<=0)return false
   vp.multiplyMatrices(a.camera.projectionMatrix,a.camera.matrixWorldInverse)
   return screenFrustum.setFromProjectionMatrix(vp).intersectsObject(nodes.Screen)
 }
 function tick(t,dt,held,tilt){
   clock=t
   sync()
   if(!power)return false
   const old=light
   light=a.reduced?1:Math.min(1,light+dt*5.8)
   u.light.value=light;u.flipped.value=tilt<-Math.PI*.5?1:0
   u.focus.value=held?1:0
   const elapsed=clock-blink
   const flashing=blink>=0&&elapsed<250
   u.flash.value=flashing&&!a.reduced?clamp(1-elapsed/61,0,1):0
   u.curtain.value=flashing&&!a.reduced?
     T.MathUtils.smoothstep(elapsed,27,68)*(1-T.MathUtils.smoothstep(elapsed,83,185)):0
   const [width,height]=a.size
   const screenHeight=Math.min(width*.25,height*.32)*renderer.getPixelRatio()
   pixels=screenHeight<194?480:768
   // A subpixel drift from the observer's breathing should not require a
   // second full draw every frame. Keep a 30 Hz feed for animated subjects;
   // a visible change of position or aim is always sampled immediately.
   const tolerance=.36*h/(f*Math.max(1,screenHeight))
   const distance=Math.max(.075,eye.position.distanceTo(a.controls.target))
   const moved=eye.position.distanceToSquared(prior)>(distance*tolerance)**2||
     1-Math.abs(eye.quaternion.dot(lastQ))>tolerance*tolerance*.125
   refresh=!review&&faceVisible()&&(moved||clock-last>=1000/30-1||live?.width!==pixels)
   return request||flashing||old!==light||refresh
 }
 function beforeRender(){
   if(!primed&&!a.touch)prime()
   if(!power||busy)return
   const expose=request
   if(expose||refresh){
     if(!live)live=film(pixels,precision)
     if(live.width!==pixels)live.setSize(pixels,pixels*2/3)
     const previous=renderer.getRenderTarget()
     const face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel()
     const show=root.visible,shadow=shade.visible
     busy=true;root.visible=false;shade.visible=false
     try{
       renderer.setRenderTarget(live)
       renderer.clear()
       renderer.render(scene,eye)
       prior.copy(eye.position);lastQ.copy(eye.quaternion);last=clock;frames++;refresh=false
       displayed=live
       // Exchange the two GPU surfaces. The last shot cannot be overwritten by live view.
       if(expose){
         const reusable=still
         still=live;live=reusable;count++;request=false;blink=clock
         u.flash.value=a.reduced?0:1
         a.invalidate()
       }
     }finally{
       root.visible=show;shade.visible=shadow
       renderer.setRenderTarget(previous,face,level)
       busy=false
     }
   }
   const source=review?still:displayed
   if(source){
     nodes.Screen.material=material
     u.review.value=review?1:0
     u.frame.value=source.texture
   }
 }
 return {eye,tick,beforeRender,shutter,playback,powerTo,
  get powered(){return power},get playing(){return review},get shots(){return count},get frames(){return frames}}
}
