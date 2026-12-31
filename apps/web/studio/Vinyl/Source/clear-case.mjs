import * as T from 'three'

// The two .84 mm windows are separate solids. Use the press, insert, catches
// and the sleeves behind each exposed window as its transmission source.
const vertexShader = /* glsl */ `
  varying vec3 pointMM;
  varying vec3 eyePoint;
  varying vec3 eyeNormal;
  varying float sideNormal;
  uniform vec3 caseOffset;
  void main() {
    vec4 p = modelViewMatrix * vec4(position, 1.);
    eyePoint = p.xyz;
    eyeNormal = normalMatrix * normal;
    sideNormal = normal.x;
    pointMM = position * 1000. + caseOffset;
    gl_Position = projectionMatrix * p;
  }
`

const fragmentShader = /* glsl */ `
  varying vec3 pointMM;
  varying vec3 eyePoint;
  varying vec3 eyeNormal;
  varying float sideNormal;
  uniform sampler2D behind;
  uniform vec4 crop;
  uniform vec4 plastic;
  uniform float lensPixels;
  uniform float clarity;

  // Coverage of an individual mould seam, including when the camera pulls back.
  float lineAt(float d, float width, float pixel) {
    return (1.-smoothstep(max(0.,width-pixel*.5),width+pixel*.5,abs(d)))
           * min(1.,2.*width/pixel);
  }
  float bevel(vec2 v, float halfSide, float radius) {
    vec2 q=abs(v)-(halfSide-radius);
    return radius-min(max(q.x,q.y),0.)-length(max(q,0.));
  }
  void main() {
    vec3 N=normalize(eyeNormal);
    vec3 V=normalize(-eyePoint);
    float cosine=clamp(dot(V,N),0.,1.);
    vec3 R=reflect(-V,N) * mat3(viewMatrix);
    vec3 q=pointMM/60.;
    float windowPane=plastic.x, rail=plastic.y, insert=plastic.z, hardware=plastic.w;
    float border=bevel(pointMM.yz,60.,3.5);
    float edgePixel=max(fwidth(border),.022);
    float ripple=abs(sideNormal);
    float fresnel=.041+.959*pow(1.-cosine,5.);
    float lengthInResin=inversesqrt(.5496+.4504*cosine*cosine);
    vec3 ray=R+vec3(.17*q.x+.052*q.z,.195*q.y+.055*q.z,.121*q.z+.051*q.y);

    // Large softbox, a black flag and the narrow returns of the light tent.
    float roof=1.-smoothstep(.14,.41,abs(ray.y-.72+.20*ray.z));
    float flag=1.-smoothstep(.11,.34,abs(ray.x+.42*ray.z+.14));
    float bar=ray.y+.38*ray.x-.17*ray.z;
    float strip=1.-smoothstep(.009,.061,abs(bar-.49));
    float line=1.-smoothstep(.013,.041,abs(ray.x+.34*ray.z-.68));
    float low=1.-smoothstep(.025,.21,abs(ray.y+.72-.16*ray.x));
    float soft=R.y+.54*R.x+.11*R.z+.29*q.y-.135*q.z;
    float card=(1.-smoothstep(.018,.14,abs(soft-.175)))*(.52+.34*q.y);
    float slit=1.-smoothstep(.004,.018+fwidth(soft),abs(soft-.255));
    float white=clamp(.118+.26*roof+.19*low+.88*strip+.84*line-.18*flag,0.,1.);
    vec3 light=mix(vec3(.021,.026,.034),vec3(1.45,1.51,1.56),white*white);
    float grazing=1.-smoothstep(.08,.5,cosine);
    float band=abs(pointMM.x);
    float bevelLight=1.-smoothstep(.56,.995,ripple);
    float edge=1.-smoothstep(.15,1.35,border);
    float lip=1.-smoothstep(1.1,3.65,border);
    float seam=lineAt(border-1.78,.22,edgePixel);
    float lineOuter=lineAt(border-.41,.16,edgePixel);
    float lineInner=lineAt(border-2.42,.14,edgePixel);
    float shoulder=lineAt(band-3.0,.24,max(.015,fwidth(band)));
    float kerf=lineAt(band-3.49,.135,max(.015,fwidth(band)));
    float roll=windowPane*clamp(.78*bevelLight+.7*seam+.7*lineOuter+.38*lineInner,0.,1.);
    float sheen=.017+.53*fresnel+.076*strip+.080*line;
    float thickness=lengthInResin*(.84*windowPane+2.1*rail+.79*insert+1.38*hardware);

    // Clear flats have almost no body colour. At the rolled returns the
    // longer optical path and multiple internal reflections read as dark/light pairs.
    float path=windowPane*(.078*lip+.20*edge+.67*roll)+rail*(.120+.28*shoulder+.19*kerf)
              +insert*(.068+.30*bevelLight)+hardware*(.245+.36*bevelLight);
    float alpha=clamp((sheen+path)*(.73+.24*thickness)+(.90-clarity)*.35,0.,.94);
    float cold=windowPane*(.82*lineOuter+.42*lineInner-.17*seam);
    float spec=clamp(white+cold+rail*(.65*kerf-.15*shoulder)+.145*hardware+.06*insert,0.,1.);
    vec3 reflected=mix(vec3(.018,.024,.033),vec3(1.92,2.04,2.12),spec*spec);
    vec3 body=mix(vec3(.285,.320,.355),vec3(.09,.116,.151),edge);
    vec3 colour=mix(light,reflected,clamp(.38+.62*path,0.,1.));
    colour=mix(colour,body,.24*insert+.07*hardware);
    // Keep grazing views of several adjacent cases optically separate.
    float pixelMM=length(fwidth(pointMM));
    float fine=1.-smoothstep(4.,19.,pixelMM);
    alpha*=.29+.71*fine;
    alpha*=smoothstep(0.,.13,cosine);
    float facing=windowPane*(1.-roll);
    float specular=clamp(facing*(.32*card+.40*slit)+.21*grazing*white+.36*lip*white,0.,1.);
    alpha=clamp(alpha+.22*specular,.0,.96);
    colour+=vec3(.955,.98,1.)*(2.05*specular+.006+.013*grazing);
    gl_FragColor=vec4(colour,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    if(lensPixels>0.) {
      // Walk the ray through both interfaces of the parallel sheet in view
      // space, then reproject the exit point relative to the entrance pixel.
      vec3 inside=refract(-V,N,1./1.49);
      vec3 walk=inside*((.00084-.000054*insert)*lengthInResin);
      vec2 shift=(walk.xy+walk.z*eyePoint.xy/(-eyePoint.z))*lensPixels/max(.001,-eyePoint.z-walk.z);
      vec2 uv=(gl_FragCoord.xy-crop.xy+clamp(shift,vec2(-5.),vec2(5.)))/crop.zw;
      vec3 transmitted=texture2D(behind,uv).rgb;
      gl_FragColor=vec4(mix(transmitted,gl_FragColor.rgb,alpha),1.);
    }
  }
`

// One small scratch region shared by the two outer faces and a lifted case.
// Never render the entire studio again for any of the twelve sheets.
function windowSource() {
  const viewport = new T.Vector2(), origin = new T.Vector2()
  const corner = new T.Vector3(), matrix = new T.Matrix4()
  let buffer
  return function capture(renderer, camera, mesh, u, strength) {
    if (renderer.getRenderTarget()) return
    renderer.getDrawingBufferSize(viewport)
    const w = viewport.x, h = viewport.y
    const focal = .5*h*camera.projectionMatrix.elements[5]
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld)
    const {min,max}=mesh.geometry.boundingBox
    let x0=w,x1=0,y0=h,y1=0
    for(let i=0;i<8;i++){
      corner.set(i&1?max.x:min.x,i&2?max.y:min.y,i&4?max.z:min.z).applyMatrix4(matrix)
      const x=(corner.x+1)*w*.5,y=(corner.y+1)*h*.5
      x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1)
    }
    x0=Math.max(0,Math.floor(x0)-7);y0=Math.max(0,Math.floor(y0)-7)
    x1=Math.min(w,Math.ceil(x1)+7);y1=Math.min(h,Math.ceil(y1)+7)
    if(x1<=x0 || y1<=y0)return
    const width=Math.min(w,Math.max(buffer?.image.width??0,Math.ceil((x1-x0)/96)*96))
    const height=Math.min(h,Math.max(buffer?.image.height??0,Math.ceil((y1-y0)/96)*96))
    if(!buffer||buffer.image.width!==width||buffer.image.height!==height){
      buffer?.dispose()
      buffer=new T.FramebufferTexture(width,height)
      buffer.minFilter=buffer.magFilter=T.LinearFilter
      buffer.name='STUDIO / clear cover'
    }
    origin.set(Math.min(x0,w-width),Math.min(y0,h-height))
    renderer.copyFramebufferToTexture(buffer,origin)
    u.crop.value.set(origin.x,origin.y,width,height)
    u.behind.value=buffer
    u.lensPixels.value=focal*strength
  }
}

export function mouldCases(slots,touch=false){
  const clarity={value:.90},behind={value:null},capture=windowSource(),cam=new T.Vector3()
  const materials=new Map()
  function make(kind,lid){
    const key=kind+Number(lid)
    if(materials.has(key))return materials.get(key)
    const m=new T.ShaderMaterial({
      name:key, vertexShader,fragmentShader,transparent:true,depthWrite:false,
      uniforms:{
        clarity,
        caseOffset:{value:lid?new T.Vector3(4.16,0,-60):new T.Vector3()},
        behind,crop:{value:new T.Vector4()},lensPixels:{value:0},
        plastic:{value:new T.Vector4(+(kind==='VR_Acrylic'),+(kind==='VR_Rail'),+(kind==='VR_Frost'),+(kind==='VR_Bead'))},
      }
    })
    materials.set(key,m)
    return m
  }
  slots.forEach((slot,i)=>{
    slot.box.traverse(mesh=>{
      if(!mesh.isMesh)return
      const kind=mesh.material.name
      if(!/^VR_(Acrylic|Rail|Frost|Bead)$/.test(kind))return
      const right=mesh.parent===slot.cover
      mesh.material=make(kind,right)
      const inner=kind==='VR_Frost'
      if(touch||(!inner&&kind!=='VR_Acrylic'))return
      mesh.onBeforeRender=(renderer,scene,camera,geometry,material)=>{
        const u=material.uniforms
        u.lensPixels.value=0
        material.uniformsNeedUpdate=true
        let strength=(right?i===slots.length-1:i===0)?1:
          T.MathUtils.smoothstep(slot.box.position.y-slot.sleeveCenter[1],.004,.024)
        if(!strength)return
        cam.setFromMatrixPosition(camera.matrixWorld)
        mesh.worldToLocal(cam)
        const facing=(right?cam.x:-cam.x)/cam.length()
        // The pivot lets the inside of the lid turn towards the viewer.
        strength*=T.MathUtils.smoothstep(right&&slot.cover.rotation.y?Math.abs(facing):facing,.05,.25)
        if(inner){
          const px=renderer.domElement.height*camera.projectionMatrix.elements[5]*.06/cam.length()
          strength*=T.MathUtils.smoothstep(px,165,275)
        }
        if(strength>0)capture(renderer,camera,mesh,u,strength)
      }
    })
  })
  return settings=>{clarity.value=settings.sleeve??.9}
}
