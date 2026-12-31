import * as T from 'three'
import {railX} from './stand.mjs'

// The main stage uses a transparent desk and an environment without a shadow
// receiver. Project regions of the actual geometry onto that same plane.
// The shadow softens according to each region's distance above the desk.
function project(a,node,parts,floor,stand){
  const geom=new T.InstancedBufferGeometry()
  geom.setIndex([0,1,2,0,2,3])
  geom.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  geom.setAttribute('surface',new T.InstancedBufferAttribute(new Float32Array(parts.flat()),4))
  geom.instanceCount=parts.length
  const material=new T.ShaderMaterial({
    uniforms:{pose:{value:node.matrixWorld},level:{value:floor+.000026},strength:{value:1}},
    transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      attribute vec4 surface;
      uniform mat4 pose;
      uniform float level;
      varying vec2 p,worldXZ;
      varying float density;
      void main(){
        vec3 o=(pose*vec4(surface.xyz,1.)).xyz;
        float h=max(0.,o.y-level);
        float cell=surface.w*length(pose[0].xyz);
        float spread=cell*.64+.228*h;
        float mass=cell/spread;
        density=.187*mass*mass*exp(-16.*h)*(1.-smoothstep(.105,.218,h));
        p=position.xy*2.85;
        vec2 uv=o.xz+vec2(.31,-.18)*h+vec2(p.x,-p.y)*spread;
        worldXZ=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(uv.x,level,uv.y,1.);
        if(density<.00022)gl_Position=vec4(-2.,0.,0.,1.);
      }`,
    fragmentShader:`
      varying vec2 p,worldXZ;
      varying float density;
      uniform float strength,level;
      void main(){
        float alpha=1.-exp(-density*strength*exp(-.5*dot(p,p)));
        if(level>0.) {
          vec2 d=abs(worldXZ-vec2(.38617,-.07887))-vec2(.0125,.07);
          alpha*=1.-smoothstep(-.001,.0001,max(d.x,d.y));
        }
        gl_FragColor=vec4(.065,.055,.049,alpha);
      }`
  })
  const mesh=new T.Mesh(geom,material)
  mesh.frustumCulled=false
  mesh.renderOrder=-8
  mesh.raycast=()=>{}
  mesh.name='DeskShadow_'+node.name
  a.scene.add(mesh)
  mesh.onBeforeRender=()=>{
    const p=node.position
    const above=p.y>=stand.position.y-.001&&p.x>.366&&p.x<.409&&p.z<0&&p.z>-.163
    material.uniforms.level.value=(above?stand.position.y:floor)+.000026
    material.uniforms.strength.value=a.settings?.active?.shadow??.9
  }
  return mesh
}

export function shadows(a,stand,instrument,profile,floor){
  const frame=[]
  const end=stand.position.y>floor?8:12
  for(const s of [-1,1]){
    for(let i=-end;i<=end;i++) {
      frame.push([s*railX,.00105,i*.003,.0043])
      if(Math.abs(i)>=end-3)frame.push([s*railX,0,i*.003,.0041])
    }
    for(let i=0;i<=22;i++){
      const t=i/22
      frame.push([s*(railX-.028*t),.005+t*.085,-.013,.00497])
    }
    for(let i=0;i<10;i++)frame.push([s*.026,.014,i*.004-.004,.0041])
  }
  project(a,stand,frame,floor,stand)
  return project(a,instrument,profile.samples,floor,stand)
}
