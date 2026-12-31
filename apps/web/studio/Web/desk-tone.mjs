import {Color} from 'three'
import {phoneDesks,softenProp} from './phone-shadow.mjs'

// Follow the actual rendered surface, including a manual theme switch.
const clear=new Color()
export function darkDesk(renderer){
  return renderer.getClearColor(clear).r<.25
}

// Strengthen the same footprint on a dark desk, retaining the blur, lifted
// object's fade and contact falloff. No second shadow texture or draw pass.
export function deskShadow(material){
  const night={value:false},weight={value:1}
  const compile=material.onBeforeCompile
  const key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+' / desk contact'
  let prepared=false
  material.onBeforeRender=(renderer,scene,camera,geometry,mesh)=>{
    if(!prepared){
      if(phoneDesks.has(scene)){
        softenProp(mesh,material.map)
        weight.value=.66
      }
      prepared=true
    }
    night.value=darkDesk(renderer)
  }
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer)
    shader.uniforms.darkDesk=night
    shader.uniforms.deskWeight=weight
    shader.fragmentShader='uniform bool darkDesk; uniform float deskWeight;\n'+shader.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `if(darkDesk){
        diffuseColor.rgb=vec3(0.);
        float clearPart=1.-diffuseColor.a;
        diffuseColor.a=mix(diffuseColor.a,1.-clearPart*clearPart*clearPart,deskWeight);
      }
      #include <alphatest_fragment>`)
  }
  return material
}
