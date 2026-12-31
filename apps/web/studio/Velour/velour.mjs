import * as T from 'three'

function randomSequence(seed){
 return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
}

// One periodic height tile shared by both pads. Each short stroke tapers
// from a darker root to a light-catching tip along the local brush direction.
function brushedPile(){
 const n=256, data=new Float32Array(n*n)
 const rand=randomSequence(900)
 const wave=x=>Math.sin(2*Math.PI*x/n)
 for(let i=0;i<30000;i++){
   const x=n*rand(), y=n*rand()
   const angle=.61*wave(2*x+y)+.48*wave(5*y-3*x)+.24*wave(8*x+4*y)+1.6*(rand()-.5)
   const u=Math.sin(angle),v=Math.cos(angle)
   const length=3+6*rand(), tone=(rand()-.48)*1.6
   for(let j=0;j<length;j++){
     const s=j/length
     const a=x+u*j+n,b=y+v*j+n,ix=a|0,iy=b|0
     const dx=a-ix,dy=b-iy
     const k=(tone+.6*(s-.5))*(1-.44*s*s)
     const row=(iy&255)*n,next=((iy+1)&255)*n,l=ix&255,r=(ix+1)&255
     data[row+l]+=k*(1-dx)*(1-dy)
     data[row+r]+=k*dx*(1-dy)
     data[next+l]+=k*(1-dx)*dy
     data[next+r]+=k*dx*dy
   }
 }
 const map=new T.DataTexture(Uint8Array.from(data,x=>T.MathUtils.clamp(128+113*x,0,255)),n,n,T.RedFormat)
 map.generateMipmaps=true
 map.wrapS=map.wrapT=T.RepeatWrapping
 map.minFilter=T.LinearMipmapLinearFilter
 map.magFilter=T.LinearFilter
 map.needsUpdate=true
 return map
}

// The toroidal UV sweep repeats every ~22 mm, with the welt at v = 2.91.
// Keep the dyed pile, but separate its direction from individual light tips.
const nap = /* glsl */`
  #include <normal_fragment_maps>
  vec3 eyeNap = normalize(vViewPosition);
  float viewNap = saturate(dot(eyeNap, nonPerturbedNormal));
  vec2 uvNap = vMapUv;
  float well = smoothstep(.42, .92, uvNap.y)*(1.-smoothstep(1.38,1.94,uvNap.y));
  vec2 flow = texture2D(normalMap, uvNap, 2.3).rg - .5;
  vec2 slope = vec2(dot(tbn[0],eyeNap), dot(tbn[1],eyeNap));
  vec2 rootUV = uvNap*vec2(14./11.,1.25);
  vec2 tipUV = rootUV - .018 * slope;
  float grain = texture2D(strokes,rootUV, -.46).r-.5;
  float glint = texture2D(strokes,tipUV, -.52).r-.5;
  vec3 baseNap = vec3(.226,.226,.236);
  diffuseColor.rgb = baseNap + pile.y * (
      .09*(diffuseColor.rgb-vec3(.263,.263,.274)) + .12*grain + .17*glint);
  diffuseColor.rgb *= 1.-.32*well;
`
const scatter = /* glsl */`
  float facing = clamp(viewNap + pile.y * (dot(flow, slope)*1.8 + .34*glint),0.,1.);
  float edgeNap = 1.-facing;
  float velvet = .74*edgeNap*edgeNap+.26*edgeNap;
  outgoingLight *= .87 + pile.x*(1.26*velvet + .1) + pile.y*.36*glint;
  #include <opaque_fragment>
`

// Stratify a single set of roots by true triangle area. A point draws one
// tapered fibre only near the contour, with no shell overdraw on the face.
function roots(g) {
 const index=g.index.array,{position,normal,uv}=g.attributes
 const count=48000, area=new Float64Array(index.length/3)
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
 let total=0
 for(let k=0;k<index.length;k+=3){
   a.fromBufferAttribute(position,index[k])
   b.fromBufferAttribute(position,index[k+1]).sub(a)
   c.fromBufferAttribute(position,index[k+2]).sub(a)
   total+=b.cross(c).length()
   area[k/3]=total
 }
 const pos=new Float32Array(count*3),norm=new Int8Array(count*3)
 const rand=randomSequence(113)
 for(let t=0,i=0;i<count;i++){
   const x=(i+rand())*total/count
   while(area[t]<x)t++
   const l=index[3*t],m=index[3*t+1],r=index[3*t+2]
   const s=Math.sqrt(rand()),u=1-s,v=s*rand(),w=s-v
   const seam=Math.abs(u*uv.getY(l)+v*uv.getY(m)+w*uv.getY(r)-2.91)
   const height=127*T.MathUtils.smoothstep(seam,0,.043)
   for(let d=0;d<3;d++){
     pos[i*3+d]=u*position.getComponent(l,d)+v*position.getComponent(m,d)+w*position.getComponent(r,d)
     norm[i*3+d]=height*(u*normal.getComponent(l,d)+v*normal.getComponent(m,d)+w*normal.getComponent(r,d))
   }
 }
 const geometry=new T.BufferGeometry()
 geometry.setAttribute('position',new T.BufferAttribute(pos,3))
 geometry.setAttribute('normal',new T.BufferAttribute(norm,3,true))
 geometry.boundingSphere=g.boundingSphere.clone()
 geometry.boundingSphere.radius+=.0004
 return geometry
}

function fringeMaterial(pile) {
 return new T.ShaderMaterial({
   uniforms:{pile, density:{value:1}, viewport:{value:1}},
   transparent:true,depthWrite:false,
   vertexShader:/* glsl */`
     #include <common>
     uniform float viewport;
     varying vec2 axis;
     varying float cover, span, lit, size;
     void main(){
       vec4 p=modelViewMatrix*vec4(position,1.);
       float h=length(normal);
       vec3 n=normalMatrix*normal;
       float facing=abs(dot(n,normalize(-p.xyz)))/max(length(n),.00001);
       if(facing>=.48||h<.01){gl_Position=vec4(2.,0.,0.,1.);gl_PointSize=1.;return;}
       vec3 rnd=fract(float(gl_VertexID)*vec3(.61803399,.3123591,.787612));
       vec3 tip=mat3(modelViewMatrix)*normal*(.00015+.00021*rnd.x);
       vec4 center=projectionMatrix*vec4(p.xyz+.5*tip,1.);
       vec2 dir=tip.xy+tip.z*p.xy/max(.0001,-p.z);
       dir+=(rnd.y-.5)*vec2(-dir.y,dir.x)*1.27;
       span=length(dir)*viewport*.5*projectionMatrix[1][1]/center.w;
       axis=dir/max(.0000001,length(dir));
       size=ceil(span+1.5);
       gl_PointSize=size;
       gl_Position=center;
       lit=(.412+.09*inverseTransformDirection(normalize(n),viewMatrix).y)*(.66+.64*rnd.z);
       cover=1.-smoothstep(.0,.48,facing);
     }`,
   fragmentShader:/* glsl */`
     uniform vec2 pile;
     uniform float density;
     varying vec2 axis;
     varying float cover, span, lit, size;
     void main(){
       vec2 p=(gl_PointCoord-.5)*vec2(1.,-1.)*size;
       float along=dot(p,axis);
       float line=abs(dot(p,vec2(axis.y,-axis.x)));
       float a=(1.-smoothstep(.05,1.09,line))*(1.-smoothstep(.08*span,.5*span+.4,abs(along+.06*span)));
       gl_FragColor=vec4(vec3(.98,.99,1.04)*lit*(.51+.71*pile.x),a*density*pile.y*cover*.43);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }`
 })
}

export function bindVelour(root) {
 const pile={value:new T.Vector2(.7,1)}, pads=[]
 root.traverse(mesh=>{
   if(mesh.isMesh && mesh.material.name==='HP_Velour')pads.push({mesh,original:mesh.material})
 })
 const strokes={value:brushedPile()}
 for(const pad of pads){
   const {mesh,original}=pad
   const m=pad.m=original.clone()
   mesh.material=m
   m.sheenRoughness=.91
   m.onBeforeCompile=s=>{
     s.uniforms.pile=pile
     s.uniforms.strokes=strokes
     s.fragmentShader='uniform vec2 pile; uniform sampler2D strokes;\n'+s.fragmentShader
       .replace('#include <normal_fragment_maps>',nap)
       .replace('#include <opaque_fragment>',scatter)
   }
   m.customProgramCacheKey=()=>'hp-velour'
   if(!mesh.geometry.boundingSphere)mesh.geometry.computeBoundingSphere()
   const fringe=pad.fringe=new T.Points(roots(mesh.geometry),fringeMaterial(pile))
   fringe.name=mesh.name+'_Nap'
   fringe.raycast=()=>{}
   mesh.add(fringe)
 }
 const center=new T.Vector3()
 return {
   apply(v,camera,heightPx){
     pile.value.set(v.wool,v.weave)
     camera.updateWorldMatrix(true,false)
     for(const {mesh,original,m,fringe} of pads){
       m.sheen=.03+.76*v.wool
       m.normalScale.copy(original.normalScale).multiplyScalar(.04+.21*v.weave)
       mesh.updateWorldMatrix(true,false)
       const sphere=mesh.geometry.boundingSphere
       center.copy(sphere.center).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
       const scale=mesh.matrixWorld.getMaxScaleOnAxis()
       const px=.00036*scale*heightPx*.5*camera.projectionMatrix.elements[5]/(camera.isPerspectiveCamera?Math.max(camera.near,-center.z):1)
       fringe.material.uniforms.viewport.value=heightPx
       fringe.material.uniforms.density.value=T.MathUtils.smoothstep(px,.72,1.56)
       fringe.visible=fringe.material.uniforms.density.value>0 && v.weave>0
     }
   },
   dispose(){
     strokes.value.dispose()
     for(const {mesh,original,m,fringe} of pads){
       mesh.material=original
       mesh.remove(fringe)
       fringe.geometry.dispose()
       fringe.material.dispose()
       m.dispose()
     }
   }
 }
}
