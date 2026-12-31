import * as THREE from 'three'

// A volume of acrylic over a finite LED die. The stock transmission buffer
// projects an infinite sheet, so its side faces also show a copy of the icon.
// Refract the ray to the actual back plane in the moving key's coordinates.
export function acrylicKey(description,panel){
  const {display,pivotMM,sizeMM}=description
  const shell=new THREE.MeshPhysicalMaterial({
    color:0xffffff,metalness:0,roughness:.031,transmission:.994,
    ior:1.49,thickness:display.capThicknessMM*.001,envMapIntensity:.95,
    attenuationColor:0xe1f5ff,attenuationDistance:.145,
    clearcoat:.17,clearcoatRoughness:.065
  })
  shell.name='K_KeyAcrylic'
  shell.customProgramCacheKey=()=>'SPACE / solid display key'
  shell.onBeforeCompile=s=>{
    const vary='varying vec3 keyMM; varying vec3 keyNormal;\n'
    s.uniforms.keyPixels=panel.uniforms.matrixImage
    s.uniforms.keyBrightness=panel.uniforms.brightness
    s.uniforms.keyArea=panel.uniforms.extent
    s.uniforms.keyBase={value:display.capBaseMM-pivotMM[0]}
    s.uniforms.keyGap={value:display.capBaseMM-display.planeMM[0]}
    s.uniforms.keyHalf={value:new THREE.Vector2(...sizeMM).multiplyScalar(.5)}
    s.uniforms.keyFace={value:new THREE.Vector2(...display.faceMM).multiplyScalar(.5)}
    s.vertexShader=vary+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nkeyMM=vec3(-position.z,position.y,position.x)*1000.;keyNormal=vec3(-normal.z,normal.y,normal.x);')
    s.fragmentShader=vary+`
      uniform sampler2D keyPixels;
      uniform float keyBrightness, keyBase, keyGap;
      uniform vec2 keyArea,keyHalf,keyFace;
    `+s.fragmentShader.replace('#include <transmission_fragment>',`
      material.transmissionAlpha=1.;
      vec3 localEye=normalize(geometryViewDir*mat3(viewMatrix)*mat3(modelMatrix));
      vec3 eye=vec3(-localEye.z,localEye.y,localEye.x);
      vec3 N=normalize(keyNormal);
      vec3 ray=refract(-eye,N,1./material.ior);
      float heightMM=clamp(keyMM.z-keyBase,0.,thickness*1000.);
      float travel=heightMM/max(-ray.z,.15);
      vec3 through=refract(ray,vec3(0.,0.,1.),material.ior);
      // The white diffuser guides the small glyph toward the viewing cone,
      // limiting lateral travel at the shallow cabinet viewing angles.
      vec2 offset=ray.xy*travel+through.xy*(keyGap/max(-through.z,.1));
      vec2 p=keyMM.xy+offset*inversesqrt(1.+.084*dot(offset,offset));
      vec2 uv=.5+p/(keyArea*1000.);
      float led=texture2D(keyPixels,uv).r;
      // Rays beyond the acrylic/air critical angle cannot see the LEDs.
      float critical=sqrt(1.-1./(material.ior*material.ior));
      float direct=smoothstep(critical,critical+.023,-ray.z);
      vec2 q=abs(p)-keyFace+2.065;
      float aperture=length(max(q,0.))+min(0.,max(q.x,q.y))-2.065;
      float visibility=direct*(1.-smoothstep(-.12,.06,aperture));
      float gate=smoothstep(.997,.99998,N.z);
      vec3 substrate=vec3(2.35,2.46,2.60)*keyBrightness;
      vec3 glyph=mix(substrate,vec3(.002,.003,.004),smoothstep(.05,.57,led)*gate);
      // The other optical path leaves through a side wall, with total internal
      // reflection at the top and base. Project that exit, not a second LED.
      float depthMM=thickness*1000.;
      vec2 toExit=(keyHalf-sign(ray.xy)*keyMM.xy)/max(abs(ray.xy),vec2(.00001));
      float reach=min(28.,min(toExit.x,toExit.y));
      vec3 exitMM=keyMM+ray*reach;
      float insideZ=exitMM.z-keyBase;
      float reflection=1.-abs(mod(insideZ/depthMM,2.)-1.);
      exitMM.z=keyBase+reflection*depthMM;
      vec4 clipPos=projectionMatrix*viewMatrix*modelMatrix*vec4(.001*vec3(exitMM.z,exitMM.y,-exitMM.x),1.);
      vec2 sideUV=.5+.5*clipPos.xy/clipPos.w;
      vec3 outside=textureLod(transmissionSamplerMap,clamp(sideUV,.001,.999),2.3).rgb;
      float throughSide=smoothstep(critical-.02,critical+.05,max(abs(ray.x),abs(ray.y)));
      float section=heightMM/depthMM;
      float access=smoothstep(-1.7,2.2,insideZ);
      vec3 sides=vec3(.84,.95,1.)*(.024+.082*section+.14*reflection*reflection);
      sides+=outside*mix(.42,.84,access);
      sides*=.58+.42*smoothstep(0.,.12,section);
      // Edge light leaks through the polished wall and falls off with the distance to the die.
      float leak=exp(-section*3.65);
      sides+=vec3(.80,.92,1.)*keyBrightness*(.48*leak+.042);
      vec3 trapped=vec3(.055,.071,.078)+.45*outside+.105*substrate;
      trapped+=vec3(.79,.90,1.)*.33*keyBrightness*exp(-max(0.,aperture)*1.9);
      vec3 internal=mix(trapped,sides,throughSide);
      vec3 back=mix(internal,glyph,visibility);
      vec3 attenuation=volumeAttenuation(mix(reach,travel,visibility)*.001,attenuationColor,attenuationDistance);
      vec3 fresnel=EnvironmentBRDF(normal,geometryViewDir,material.specularColorBlended,material.specularF90,material.roughness);
      totalDiffuse=mix(totalDiffuse,(1.-fresnel)*back*attenuation,transmission);
    `)
  }
  return shell
}

// Soft white light on the fixed side panel directly behind a moving key.
export function keySpill(parent,description,source){
  const side=description.sizeMM[0]
  const surface=new THREE.PlaneGeometry(.033,.033)
  const glow=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{power:source.uniforms.brightness,halfSide:{value:.5*side}},
    vertexShader:`varying vec2 p;
      void main(){
        p=position.xy*1000.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec2 p;uniform float halfSide,power;
      void main(){
        vec2 q=abs(p)-vec2(halfSide-2.68);
        float d=length(max(q,0.))+min(max(q.x,q.y),0.)-2.68;
        float r=max(0.,d);
        float spill=(.52*exp(-.81*r)+.14*exp(-.095*r*r))*smoothstep(-.55,0.,d);
        gl_FragColor=vec4(.89,.96,1.,spill*power);
        #include <colorspace_fragment>
      }`
  })
  const mesh=new THREE.Mesh(surface,glow)
  mesh.name=description.display.node+'_Spill'
  mesh.rotation.y=Math.PI/2
  mesh.position.fromArray(description.pivotGLB)
  mesh.position.x+=.000065
  mesh.renderOrder=13;mesh.raycast=()=>{}
  parent.add(mesh)
  return ()=>{mesh.removeFromParent();glow.dispose();surface.dispose()}
}
