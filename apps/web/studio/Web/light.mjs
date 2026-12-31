import * as T from 'three'
import {deskShadow} from './desk-tone.mjs'
import {cabinetShade,phoneDesks} from './phone-shadow.mjs'
export function panel(root,s){
 const count=s.cols*s.rows
 for(const key of s.meshNames)root.getObjectByName(key).visible=false
 const f=new Uint8Array(count)
 const map=new T.DataTexture(f,s.cols,s.rows,T.RedFormat,T.UnsignedByteType)
 map.minFilter=T.NearestFilter;map.magFilter=T.NearestFilter;map.generateMipmaps=false
 const u={matrixData:{value:map},size:{value:1},lit:{value:1},fade:{value:1},sharp:{value:.5},halo:{value:.36},blurSize:{value:4}}
 const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,uniforms:u,
 vertexShader:`
 varying vec2 local;
 void main(){
   local=vec2(position.x,-position.y)*1000.;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
 fragmentShader:`
 varying vec2 local;
 uniform sampler2D matrixData;
 uniform float size,lit,fade,sharp,halo,blurSize;
 void main(){
   vec2 frag=local/4.2+vec2(31.5,15.5);
   vec2 cell=floor(frag+.5);
   float pixel=max(length(dFdx(local)),length(dFdy(local)));
   float a=.45*pixel+.07+.51*sharp;
   float diff=max(.14,.45*size+.51*sharp);
   float strength=0.;float unlit=0.;
   for(int i=-1;i<=1;++i)for(int j=-1;j<=1;++j){
      vec2 slot=cell+vec2(float(i),float(j));
      if(slot.x<0.||slot.x>63.||slot.y<0.||slot.y>31.)continue;
      vec2 signal=(slot+.5)/vec2(64.,32.);
      float k=texture2D(matrixData,signal).r;
      float d=length(frag-slot)*4.2;
      float core=1.-smoothstep(.483*size-a,.483*size+a,d);
      if(k<.001){unlit+=fade*.74*core;continue;}
      float b=(1.-smoothstep(.73,1.,d/blurSize))*exp(-4.6*d*d/(blurSize*blurSize));
      float soft=exp(-1.33*d*d/(diff*diff));
      strength+=lit*k*(core*(1.-.36*sharp)+.53*soft*sharp+.42*halo*b);
   }
   float power=clamp(strength,0.,1.);
   float off=clamp(unlit,0.,1.);
   float a0=power+off*(1.-power);
   gl_FragColor=vec4(vec3((power+off*(1.-power)*.035)/max(.0001,a0)),a0);
 }`})
 const p=new T.Mesh(new T.PlaneGeometry(.276,.145),mat);p.name='ActiveMatrix';p.renderOrder=9;p.raycast=()=>{}
 p.position.set(s.planeMM[0]*.001,s.planeMM[2]*.001,-s.planeMM[1]*.001)
 root.add(p)
 return {
    pixels(levels){
       if(levels.length!==count)throw Error('主屏需要完整的 64 × 32 帧')
       let changed=false
       for(let i=0;i<count;i++){
          const next=Math.round(255*T.MathUtils.clamp(levels[i],0,1))
          if(next!==f[i]){changed=true;f[i]=next}
       }
       if(changed)map.needsUpdate=true
    },
    set(s){u.size.value=s.led;u.lit.value=s.light;u.fade.value=s.ghost;u.sharp.value=s.blur;u.halo.value=s.bloom;u.blurSize.value=s.spread}
 }
}
function desktopShade(){
 const c=document.createElement('canvas');c.width=2048;c.height=c.width*5/8
 const ctx=c.getContext('2d'),F=c.width/1.44
 ctx.translate(c.width/2-.116*F,c.height/2-.006*F)
 const rect=(x,z,w,d,r,blur,alpha)=>{
    const ink='rgba(24,21,19,'+alpha+')'
    ctx.filter='blur('+blur*F+'px)';ctx.fillStyle=ink
    ctx.beginPath();ctx.roundRect((x-w/2)*F,(z-d/2)*F,w*F,d*F,r*F);ctx.fill()
 }
 rect(.247,-.111,.49,.18,.055,.069,.18)
 rect(.21,-.086,.406,.15,.037,.024,.29)
 rect(.20,-.077,.393,.145,.028,.012,.20)
 rect(-.098,-.14,.169,.18,.055,.066,.105)
 for(const x of [.043672,.353672])for(const z of [-.02886867,-.12886867]){
    rect(x,z,.032,.027,.011,.007,.47);rect(x,z,.020,.02,.01,.0015,.85)
 }
 return c
}
export function ground(scene,cable,touch=false){
 if(touch)phoneDesks.add(scene)
 const tex=new T.CanvasTexture(touch?cabinetShade():desktopShade());tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=touch?1:8
 const mat=new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,toneMapped:false})
 const plane=new T.Mesh(new T.PlaneGeometry(1.44,.90),mat)
 plane.rotation.x=-Math.PI/2;plane.position.set(.116,-.02204,.006);plane.renderOrder=-10;scene.add(plane)
 return deskShadow(mat)
}
