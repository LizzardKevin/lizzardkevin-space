// Local detail for the Player. Keep the main scene's light rig, wear masks,
// transmission controls and tone mapper. All distances in the shader are mm.
const clear = `
  vec3 vv=normalize(vViewPosition);
  vec3 re=inverseTransformDirection(reflect(-vv,normal),viewMatrix);
  float f=pow(1.-max(0.,dot(vv,normal)),2.6);
  vec3 q=playerP / 60.;
  float height=q.y+.27*q.z+.18*q.x;
  float bar=height+.57*re.x+.26*re.z-.25*re.y;
  float broad=1.-smoothstep(.02,.28,abs(bar-.46));
  float strip=1.-smoothstep(.006,.042,abs(bar-.55));
  float shade=1.-smoothstep(.055,.235,abs(bar+.31));
  float bounce=1.-smoothstep(.008,.062,abs(bar+.89));
  float frame=max(abs(playerP.y),abs(playerP.z));
  float edge=smoothstep(56.6,59.8,frame);
  float bead=(1.-smoothstep(.22,1.24,abs(frame-58.5)))*.83;
  float glint=.089*broad+.14*strip+.1*bounce+.18*f+.34*bead;
  outgoingLight=mix(outgoingLight,vec3(.11,.16,.21),shade*.26+edge*.19);
  outgoingLight+=glint*vec3(.97,.995,1.04);
  diffuseColor.a=min(.92,diffuseColor.a+glint*.51+edge*.136+shade*.072);
  // The nearly edge-on return bends can be finer than one fragment.
  // Weight them by projected area to prevent a bright sliver over the ink.
  float footprint=length(fwidth(playerP));
  diffuseColor.a*=smoothstep(0.,.2,dot(normal,vv))*(1.-smoothstep(4.,24.,footprint));
`
const resin = `
  vec2 uv=playerP.zy;
  vec2 direction=normalize(uv);
  float radius=length(uv);
  vec3 vv=normalize(vViewPosition);
  vec3 re=inverseTransformDirection(reflect(-vv,normal),viewMatrix);
  vec2 projected=normalize(vec2(re.y+.37,-.52+re.z));
  float lobe=abs(dot(direction,projected));
  float comb=sin(radius*21.8)*.5+.5;
  float coverage=1.-smoothstep(.095,.42,fwidth(radius));
  float light=(.135*pow(lobe,11.)+.34*pow(lobe,118.))*(.73+.27*coverage*comb);
  float rim=1.-smoothstep(.18,.56,abs(radius-53.92));
  float key=1.-smoothstep(.018,.063,abs(dot(direction,projected)-.22));
  outgoingLight=outgoingLight*.91+vec3(light+key*.057+rim*.072);
  diffuseColor.a=clamp(diffuseColor.a+light*.29,.035,.915);
`
const windowLight = `
  vec3 vv=normalize(vViewPosition);
  vec3 ray=inverseTransformDirection(reflect(-vv,normal),viewMatrix);
  vec3 q=playerP/60.;
  float line=q.y-.34*q.z+.51*ray.y+.32*ray.z;
  float sheen=(1.-smoothstep(.12,.39,abs(line-.47)))*.104;
  sheen+=(1.-smoothstep(.004,.034,abs(line-.56)))*.28;
  float dark=1.-smoothstep(.04,.31,abs(line+.52));
  outgoingLight=outgoingLight*(1.-.39*dark)+vec3(sheen);
  diffuseColor.a=clamp(diffuseColor.a*.69+.4*sheen+.028*dark,.013,.86);
`
const turned = `
  vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
  float lay=dot(playerP,vec3(.031,.024,-.009))+.8*ray.z;
  float satin=.34*pow(max(0.,cos(lay*2.65)),6.);
  float edge=.28*pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
  outgoingLight=outgoingLight*(.78+.14*cos(lay*4.3))+vec3(satin+edge);
`
const label = `
  vec3 v=normalize(vViewPosition);
  vec3 r=inverseTransformDirection(reflect(-v,normal),viewMatrix);
  float ink=pow(max(dot(r,normalize(vec3(.46,.72,.47))),0.),33.);
  outgoingLight=.91*diffuseColor.rgb+.089*outgoingLight+.035*ink;
`
// Print on the same fragments as the backing, using the actual front cap
// triangles as a coverage mask. The 52-micron relief remains in the CAD/GLB.
function printSpines(root){
  if(typeof document==='undefined')return // the Node kinematics test does not render
  const rack=root.getObjectByName('VR_Rack')
  const Texture=rack.getObjectByName('VD_Press_01').material.map.constructor
  rack.traverse(paper=>{
    if(!paper.name.startsWith('VR_Paper_'))return
    const id=paper.name.slice('VR_Paper_'.length)
    const part=k=>paper.parent.getObjectByName('VR_'+k+'_'+id)
    const face=part('Face')
    const pieces=face.userData.reserved?[face]:[face,part('Title'),part('Stamp')]
    const canvas=document.createElement('canvas')
    canvas.width=160;canvas.height=1024
    const ctx=canvas.getContext('2d',{alpha:false})
    const geo=paper.geometry
    geo.computeBoundingBox()
    const {min,max}=geo.boundingBox,w=max.x-min.x,h=max.y-min.y
    ctx.fillStyle='#fff'
    ctx.beginPath()
    const x=i=>(i-min.x)*canvas.width/w,y=i=>(i-min.y)*canvas.height/h
    for(const part of pieces){
      const {index,attributes:{position,normal}}=part.geometry
      for(let i=0;i<index.count;i+=3){
        const a=index.getX(i)
        if(normal.getZ(a)<.99)continue
        const b=index.getX(i+1),c=index.getX(i+2)
        ctx.moveTo(x(position.getX(a)),y(position.getY(a)))
        ctx.lineTo(x(position.getX(b)),y(position.getY(b)))
        ctx.lineTo(x(position.getX(c)),y(position.getY(c)))
        ctx.closePath()
      }
      part.visible=false
    }
    ctx.fill()
    const texture=new Texture(canvas)
    texture.name='SpineInk_'+id
    texture.flipY=false
    texture.anisotropy=4
    texture.needsUpdate=true
    const m=paper.material,compile=m.onBeforeCompile,cache=m.customProgramCacheKey()
    // Keep the clear rail behind its own paper even when they quantize to
    // neighbouring depth values. No angle-dependent slope bias.
    m.polygonOffset=true
    m.polygonOffsetUnits=-2
    m.customProgramCacheKey=()=>cache+'::spine'
    m.onBeforeCompile=(s,renderer)=>{
      compile.call(m,s,renderer)
      s.uniforms.spineInk={value:pieces[0].material.color}
      s.uniforms.spineCoverage={value:texture}
      s.uniforms.spineBounds={value:[min.x*1000,min.y*1000,w*1000,h*1000]}
      s.uniforms.spineZ={value:(min.z+max.z)*500}
      s.fragmentShader=`
        uniform vec3 spineInk;
        uniform sampler2D spineCoverage;
        uniform vec4 spineBounds;
        uniform float spineZ;
      `+s.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        vec2 spineUV=(playerP.xy-spineBounds.xy)/spineBounds.zw;
        float coverage=texture2D(spineCoverage,spineUV).r*step(spineZ,playerP.z);
        diffuseColor.rgb=mix(diffuseColor.rgb,spineInk,coverage);
      `)
    }
  })
}
function coat(obj,key,body,dye){
  const m=obj.material
  if(m.userData.playerCoat)return
  m.userData.playerCoat=true
  const compile=m.onBeforeCompile
  const cache=m.customProgramCacheKey()
  m.customProgramCacheKey=()=>cache+'::player-'+key
  m.onBeforeCompile=(s,renderer)=>{
    compile.call(m,s,renderer)
    if(dye){
      s.uniforms.playerDye=dye
      s.fragmentShader='uniform float playerDye;\n'+s.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        float pigment=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        diffuseColor.rgb=mix(vec3(pigment),diffuseColor.rgb,playerDye);
      `)
    }
    s.vertexShader='varying vec3 playerP;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nplayerP=position*1000.;')
    s.fragmentShader='varying vec3 playerP;\n'+s.fragmentShader.replace('#include <opaque_fragment>', '{\n'+body+'\n}\n#include <opaque_fragment>')
  }
  m.needsUpdate=true
}
export function finishVinyl(root){
  const dye={value:1}
  root.traverse(o=>{
    if(!o.isMesh)return
    const n=o.name
    if(/^VR_(Right|Left|Spine|Lip|Seat|Recess|Liner|Guide|Pivot|Catch|Hub|Saddle)/.test(n)) {
      // Right leaf geometry is relative to the hinge at the rear of the case.
      const moving=/^VR_(Right|Lip|Recess)_/.test(n)
      coat(o,moving?'lid':'sheet',moving?clear.replace('vec3 q=playerP /','vec3 q=(playerP+vec3(4.16,0.,-60.)) /').replace('abs(playerP.z)','abs(playerP.z-60.)'):clear)
    } else if(/^VD_Press_/.test(n))coat(o,'press',resin,dye)
    else if(/^VD_Rim_/.test(n))coat(o,'vinyl-edge','',dye)
    else if(/^VP_Window$/.test(n))coat(o,'reader-glass',windowLight)
    else if(n==='VP_Eject_Cap'){
      o.material=o.material.clone()
      o.material.toneMapped=false
      coat(o,'eject',label)
    } else if(/^VP_(Platter|PivotBase|MotorShield|Lever|.*_Wheel|.*_Teeth|Flip_Cap)$/.test(n)){
      o.material=o.material.clone()
      coat(o,'turned',turned)
    }
    else if(/^(VR_(Title|Stamp|Face|Paper)|VD_(Arc|Stamp|Mark|Label|Border))_/.test(n)){
      o.material.toneMapped=false
      coat(o,'ink',label)
    }
  })
  printSpines(root)
  return settings=>{dye.value=settings.saturation??1}
}
