import * as T from 'three'
import {drawDisplay,field,fieldFragment} from './card.mjs'

// Millimetres. Keep the existing 74.76 × 37.38 mm active area and paper slot.
// The same pitch defines every bore, recessed emitter, and optical footprint.
const cols=120,rows=60,pitch=74.76/cols,bore=.338,foil=.128
const screen={columns:cols,rows,pitchMM:pitch,boreMM:bore,foilMM:foil,width:960,height:480}
const X=353.67199,Y=349.931375,Z=-3.86867
function rounded(cx,cy,w,h,r){
  const p=new T.Shape(),x=cx-w/2,y=cy-h/2
  p.moveTo(x+r,y);p.lineTo(x+w-r,y)
  p.absarc(x+w-r,y+r,r,-Math.PI/2,0)
  p.lineTo(x+w,y+h-r);p.absarc(x+w-r,y+h-r,r,0,Math.PI/2)
  p.lineTo(x+r,y+h);p.absarc(x+r,y+h-r,r,Math.PI/2,Math.PI)
  p.lineTo(x,y+r);p.absarc(x+r,y+r,r,Math.PI,Math.PI*1.5)
  p.closePath()
  return p
}
function metalPlate(){
  const outline=rounded(X,(314.94+375.92274)*.5,90.12,60.98274,.06)
  const aperture=new T.Path(),w=cols*pitch*.5,h=rows*pitch*.5
  aperture.moveTo(X-w,Y-h);aperture.lineTo(X-w,Y+h)
  aperture.lineTo(X+w,Y+h);aperture.lineTo(X+w,Y-h);aperture.closePath()
  outline.holes.push(rounded(X,322,80,4,.85),aperture)
  const edge=new T.ExtrudeGeometry(outline,{depth:foil,bevelEnabled:false,curveSegments:5})
  edge.translate(0,0,Z-foil).scale(.001,.001,.001)
  const n=12,offset=edge.attributes.position.count,count=cols*rows
  const coordinates=new Float32Array(3*(offset+count*n*6)),normals=new Float32Array(coordinates.length)
  const indices=new Uint32Array(offset+count*n*18)
  coordinates.set(edge.attributes.position.array);normals.set(edge.attributes.normal.array)
  edge.dispose()
  for(let i=0;i<offset;i++)indices[i]=i
  let index=offset,vertex=offset*3
  function point(x,y,z,nx,ny,nz){
    coordinates[vertex]=x*.001;normals[vertex++]=nx
    coordinates[vertex]=y*.001;normals[vertex++]=ny
    coordinates[vertex]=z*.001;normals[vertex++]=nz
  }
  const radial=Array.from({length:n},(_,i)=>{
    const a=Math.PI/4+2*Math.PI*i/n,u=Math.cos(a),v=Math.sin(a)
    const r=.5*pitch/Math.max(Math.abs(u),Math.abs(v))
    return [u,v,u*r,v*r,u*bore/2,v*bore/2]
  })
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const x=X+(i+.5-cols/2)*pitch,y=Y+(rows/2-j-.5)*pitch
    const start=vertex/3
    for(let k=0;k<n;k++){
      const [u,v,ox,oy,hx,hy]=radial[k]
      point(x+ox,y+oy,Z,0,0,1);point(x+hx,y+hy,Z,0,0,1)
      point(x+hx,y+hy,Z,-u,-v,0);point(x+hx,y+hy,Z-foil,-u,-v,0)
      point(x+hx,y+hy,Z-foil,0,0,-1);point(x+ox,y+oy,Z-foil,0,0,-1)
      for(let q=0;q<6;q+=2){
        const a=start+6*k+q,b=start+6*((k+1)%n)+q
        indices[index++]=a;indices[index++]=b;indices[index++]=a+1
        indices[index++]=b;indices[index++]=b+1;indices[index++]=a+1
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(coordinates,3))
  g.setAttribute('normal',new T.BufferAttribute(normals,3))
  g.setIndex(new T.BufferAttribute(indices,1))
  g.computeBoundingSphere();g.computeBoundingBox()
  return g
}
const lensVertex=`
uniform sampler2D art;
varying vec3 light;
varying vec3 axis;
void main(){
  vec2 cell=instanceMatrix[3].xy/vec2(.07476,.03738)+.5;
  light=textureLod(art,cell,2.).rgb;
  axis=normalMatrix*normal;
  gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
}`
const lensFragment=`
varying vec3 light;
varying vec3 axis;
void main(){
  float front=max(0.,normalize(axis).z);
  vec3 col=light*(1.3+front*1.2)+vec3(.043*pow(front,14.));
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`
const planeVertex=`
varying vec2 st;
void main(){
  st=uv;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const planeFragment=`
uniform sampler2D art;
uniform float pulse;
varying vec2 st;
void main(){
  vec2 p=(st-.5)*vec2(2.,1.);
  vec2 d=abs(p)-vec2(.78,.28);
  float sdf=length(max(d,0.))+min(0.,max(d.x,d.y))-.22;
  float rim=1.-smoothstep(-.235,-.006,sdf);
  #ifdef DIRECT_FIELD
    vec3 rgb=clamp(sampleFieldAt(st*size),0.,1.);
    vec3 col=sRGBTransferEOTF(vec4(rgb,1.)).rgb;
  #else
    vec3 col=texture2D(art,st).rgb;
  #endif
  float wave=1.-smoothstep(0.,.19,abs(length(p)-pulse*1.44));
  col+=wave*vec3(.14,.22,.25)*(1.-smoothstep(.54,.96,pulse));
  #ifdef FOIL
    vec2 cell=st*vec2(120.,60.);
    float spread=exp(-7.5*dot(fract(cell)-.5,fract(cell)-.5));
    float power=max(col.r,max(col.g,col.b));
    float unresolved=smoothstep(.48,1.20,length(fwidth(cell)));
    vec3 hue=col/max(.001,power);
    float led=(.115+.51*spread)*pow(power,.62);
    vec3 diffuse=mix(vec3(.235),col*1.47,.53);
    float opacity=mix(led,.94,unresolved);
    vec3 rgb=mix(hue*led,diffuse*.94,unresolved)/max(.001,opacity);
    gl_FragColor=vec4(rgb,opacity*mix(.25+.66*unresolved,1.,rim));
  #else
    float bright=max(col.r,max(col.g,col.b));
    gl_FragColor=vec4(col*1.28,rim*(.59+.4*smoothstep(.01,.25,bright)));
  #endif
  #include <colorspace_fragment>
}`
export function bindEmitters(group,plate,touch=false){
  const c=document.createElement('canvas');c.width=screen.width;c.height=screen.height
  const tex=new T.CanvasTexture(c)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  const uniforms={art:{value:tex},pulse:{value:1}}
  // The transparent phone panel spans a few thousand pixels. Shade those
  // fragments in the scene itself rather than copying a second GL context
  // through Canvas2D every frame. Printing still renders the full card.
  let signature
  if(touch){
    uniforms.size={value:[screen.width,screen.height]}
    for(const name of ['mode','elapsed','flow','shape','dark','middle','bright','highlight'])uniforms[name]={value:null}
  }
  const lens=new T.SphereGeometry(.000146,8,3,0,Math.PI*2,0,Math.PI/2)
  lens.rotateX(Math.PI/2).scale(1,1,.56)
  const led=new T.InstancedMesh(lens,new T.ShaderMaterial({vertexShader:lensVertex,fragmentShader:lensFragment,uniforms,toneMapped:false}),cols*rows)
  led.name='T_Live'
  const m=new T.Matrix4()
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    led.setMatrixAt(j*cols+i,m.makeTranslation((i+.5-cols/2)*pitch*.001,(rows/2-j-.5)*pitch*.001,-.000042))
  }
  function face(metal){
    const direct=touch&&!metal
    const mat=new T.ShaderMaterial({vertexShader:planeVertex,fragmentShader:direct?fieldFragment+planeFragment:planeFragment,
      defines:metal?{FOIL:1}:direct?{DIRECT_FIELD:1}:{},
      uniforms,transparent:true,depthWrite:false,toneMapped:false,blending:T.NormalBlending})
    const surface=new T.Mesh(new T.PlaneGeometry(metal?.07476:.0796,metal?.03738:.0398),mat)
    surface.name=metal?'T_Aura':'T_FloatingScreen'
    surface.position.z=metal?.000211:0;surface.renderOrder=14
    return surface
  }
  const aura=face(true),panel=face(false)
  group.add(led,aura,panel)
  const clear=plate.geometry
  let metal=null
  function setSkin(skin){
    const aluminium=skin===1
    led.visible=aura.visible=aluminium;panel.visible=!aluminium
    if(aluminium){
      metal??=metalPlate()
      plate.geometry=metal
    }else{
      plate.geometry=clear
      const m=plate.material
      if(m.transmission>0){
        m.thickness=.000128;m.roughness=.036;m.dispersion=0;m.transmission=.955
        m.ior=1.49;m.attenuationDistance=.00048;m.attenuationColor.setHex(0x9aaab1)
        m.depthWrite=false
      }
    }
  }
  return {screen,setSkin,update(text,time,reduced){
    if(touch&&panel.visible){
      if(signature?.name!==text){
        signature=field(text)
        uniforms.mode.value=signature.algorithm
        for(const name of ['flow','shape','dark','middle','bright','highlight'])uniforms[name].value=signature[name]
      }
      uniforms.elapsed.value=time
    }else{
      drawDisplay(c,{text,time})
      tex.needsUpdate=true
    }
    uniforms.pulse.value=reduced?1:Math.min(1,time/.49)
  },dispose(){
    for(const mesh of [led,aura,panel]){
      mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose()
    }
    plate.geometry=clear;metal?.dispose();led.dispose();tex.dispose()
  }}
}
