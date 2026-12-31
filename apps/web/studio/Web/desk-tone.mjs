import {Color} from 'three'

// Projected work temporarily uses light paper even on a dark phone. Follow
// the surface actually being rendered, including a manual theme switch.
const clear=new Color()
export function darkDesk(renderer){
  return renderer.getClearColor(clear).r<.25
}

// Strengthen the same footprint on a dark desk, retaining the blur, lifted
// object's fade and contact falloff. No second shadow texture or draw pass.
export function deskShadow(material){
  const night={value:false}
  const compile=material.onBeforeCompile
  const key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+' / desk contact'
  material.onBeforeRender=renderer=>{night.value=darkDesk(renderer)}
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer)
    shader.uniforms.darkDesk=night
    shader.fragmentShader='uniform bool darkDesk;\n'+shader.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `if(darkDesk){
        diffuseColor.rgb=vec3(0.);
        float clearPart=1.-diffuseColor.a;
        diffuseColor.a=1.-clearPart*clearPart*clearPart;
      }
      #include <alphatest_fragment>`)
  }
  return material
}
