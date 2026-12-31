import * as T from 'three'
// Apply the lens after Three's physical transmission and ACES resolve. The same
// radial mapping is used by the ray picker.
export function projectLens(px,py,width,height,amount,toSource){
 const x=px*2/width-1,y=py*2/height-1
 const ar=width/height
 const k=amount*.60*(x*x*ar*ar+y*y)/(1+ar*ar)
 let s=1+k
 if(!toSource){
   s=1
   for(let j=0;j<7;j++)s-=(s*(1+k*s*s)-1)/Math.max(.18,1+3*k*s*s)
 }
 return [(1+x*s)*width*.5,(1+y*s)*height*.5]
}
export function finish(renderer){
 const viewport=new T.Vector2(),origin=new T.Vector2()
 const quad=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
 let buffer
 const u={frame:{value:null},size:{value:viewport},lens:{value:new T.Vector4()},grade:{value:new T.Vector4()}}
 const mat=new T.ShaderMaterial({depthTest:false,depthWrite:false,toneMapped:false,uniforms:u,
  vertexShader:`varying vec2 coord;
  void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`
  varying vec2 coord;
  uniform sampler2D frame;
  uniform vec4 lens,grade;
  uniform vec2 size;
  float brightness(vec3 x){return dot(x,vec3(.2126,.7152,.0722));}
  float grain(vec2 p){vec3 u=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));u+=dot(u,u.yzx+33.33);return fract((u.x+u.y)*u.z);}
  void main(){
    vec2 px=coord*2.-1.;
    float aspect=size.x/size.y;
    vec2 xy=px*vec2(aspect,1.);
    float r2=dot(xy,xy)/(1.+aspect*aspect);
    vec2 d=px*(1.+.60*lens.x*r2);
    vec2 sampleUV=(1.+d)*.5;
    vec3 color=vec3(.92941,.92941,.91765);
    if(max(abs(d.x),abs(d.y))<.99999){
       vec2 delta=1./size;
       color=texture2D(frame,sampleUV).rgb;
       vec3 n=vec3(0.);vec3 soft=vec3(0.);
       for(int i=0;i<4;i++){
         vec2 b=(i==0?vec2(1.,0.):i==1?vec2(-1.,0.):i==2?vec2(0.,1.):vec2(0.,-1.))*delta;
         n+=texture2D(frame,sampleUV+b).rgb;
         soft+=texture2D(frame,sampleUV+b*3.55).rgb;
       }
       n*=.25;soft*=.25;
       color+=clamp(color-n,vec3(-.1),vec3(.1))*lens.w*.89;
       float light=max(0.,brightness(soft)-.74);
       color=mix(color,soft,.065*lens.z)+lens.z*light*max(.05,1.-brightness(color))*.7;
    }
    color=mix(vec3(brightness(color)),color,grade.x);
    color=(color-.5)*grade.y+.5;
    color+=vec3(.051,.005,-.063)*grade.z;
    color*=1.-lens.y*r2*r2*.62;
    color+=(grain(gl_FragCoord.xy)-.5)*grade.w*.075;
    gl_FragColor=vec4(clamp(color,0.,1.),1.);
  }`})
 quad.add(new T.Mesh(new T.PlaneGeometry(2,2),mat))
 return v=>{
   renderer.getDrawingBufferSize(viewport)
   if(!buffer||buffer.image.width!==viewport.x||buffer.image.height!==viewport.y){
     buffer?.dispose()
     buffer=new T.FramebufferTexture(viewport.x,viewport.y)
     buffer.minFilter=buffer.magFilter=T.LinearFilter
     buffer.name='SPACE / studio frame'
     u.frame.value=buffer
   }
   u.lens.value.set(v.warp,v.vignette,v.glow,v.sharp)
   u.grade.value.set(v.chroma,v.contrast,v.warmth,v.grain)
   renderer.copyFramebufferToTexture(buffer,origin)
   renderer.setViewport(0,0,viewport.x/renderer.getPixelRatio(),viewport.y/renderer.getPixelRatio())
   renderer.render(quad,camera)
 }
}
