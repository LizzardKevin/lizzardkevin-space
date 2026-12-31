// Translated ink is drawn in two passes (DOM and 3D). Both consume the
// same cells in screen pixels, including text on a tilted piece of plastic.
export function bindLanguageInk(a,material,printed=false){
  if(!a.touch)return
  const ink=a.languageInk??={value:new Float32Array([0,1,1])}
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+(printed?':printInk':':captionInk')
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    shader.uniforms.languageInk=ink
    shader.fragmentShader='uniform vec3 languageInk;\n'+shader.fragmentShader.replace(
      '#include <alphatest_fragment>',`
      if(languageInk.x>0.0){
        vec2 cell=floor(gl_FragCoord.xy*2.0/languageInk.x);
        float opacityInk=mix(languageInk.y,languageInk.z,mod(cell.x+cell.y,2.0));
        ${printed?`
        vec3 paper=mix(vec3(1.,.162,.0273),vec3(1.,.9473,.8148),step(.31640625,vMapUv.y));
        diffuseColor.rgb=mix(paper*vColor.rgb,diffuseColor.rgb,opacityInk);`:'diffuseColor.a*=opacityInk;'}
      }
      #include <alphatest_fragment>`)
  }
}
