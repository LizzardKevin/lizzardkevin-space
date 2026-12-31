import * as T from 'three'

// All distances below are in the original instrument's coordinates. Reconstruct
// small nearby reflections that a distant studio environment cannot contain.
export function clearFinish(atlas,unit){
  const finish=new T.MeshPhysicalMaterial({
    name:'Sugi_Wraith_Fire',map:atlas,roughness:.39,metalness:.042,
    clearcoat:1,clearcoatRoughness:.084,specularIntensity:.155,ior:1.48
  })
  finish.onBeforeCompile=shader=>{
    const vars='varying vec3 localPoint, localEye, localNormal;\n'
    shader.vertexShader=vars+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      localPoint=position*${(1/unit).toFixed(1)};
      localEye=(vec4(-mvPosition.xyz,0.)*modelViewMatrix).xyz;
      localNormal=normal;
    `)
    shader.fragmentShader=vars+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float vein=smoothstep(0.009,0.078,diffuseColor.r-1.9*diffuseColor.g);
      vec3 look=normalize(localEye);
      vec3 glossNormal=normalize(localNormal);
      vec3 ray=reflect(-look,glossNormal);
      vec2 slope=ray.xy/max(0.18,ray.z);
      vec2 refractXY=(look.xy-glossNormal.xy)*0.00178;
      vec3 suspended=texture2D(map,vMapUv-refractXY).rgb;
      float flake=smoothstep(0.021,0.4,suspended.r-suspended.g);
      diffuseColor.rgb*=1.0+vein*(-0.045+0.17*flake);
      diffuseColor.rgb+=vec3(.018,.011,.012)*vein*flake*flake;
      vec2 xy=localPoint.xy;
      float mirror=0.0, silver=0.0;
      if(localPoint.y<310.0 && localPoint.z>8.0 && glossNormal.z>0.55){
        vec2 reflected=xy+(39.0-localPoint.z)*slope;
        float stepX=18.0-(reflected.y-84.0)*0.00996;
        float i=clamp(floor(reflected.x/stepX+0.5),-2.,2.);
        float core=reflected.x-i*stepX;
        float w=1.02-i*.24;
        float band=smoothstep(79.,85.,reflected.y)*(1.-smoothstep(284.,288.,reflected.y));
        float footprint=min(length(fwidth(reflected)),6.0);
        float spread=1.0+footprint*.65;
        mirror=(1.-smoothstep(.0,spread+w,abs(core)))*band;
        silver=(1.-smoothstep(.0,spread*.77,abs(core-.49*w)))*band;
        // Cylindrical knob walls and the small knurled adjusters reflected in the varnish.
        vec2 sampleXY=xy+(29.-localPoint.z)*slope;
        float k=clamp(floor((182.-sampleXY.y)/30.5+.5),0.,2.);
        float d=length((sampleXY-vec2(85.+k*18.45,182.-k*30.5))/(1.+abs(slope)*.52));
        k=clamp(floor((116.5-sampleXY.y)/34.+.5),0.,2.);
        vec2 wall=(sampleXY-vec2(79.5,116.5-k*34.))/(1.+abs(slope)*.62);
        float ring=1.-smoothstep(6.,7.9,length(wall));
        mirror+=.96*(1.-smoothstep(8.,10.5,d))+.86*ring;
        silver+=ring*pow(.5+.5*cos(wall.x*6.),4.)*.65;
      }
    `).replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,0.257+0.09*flake,vein);
      metalnessFactor+=vein*(0.054+0.082*flake);
    `).replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>
      // Reduce the broad light-card reflection at near-normal incidence only.
      // The curved rim, point highlights and pigment response stay independent.
      float straight=smoothstep(.74,.966,abs(dot(geometryClearcoatNormal,geometryViewDir)));
      float face=straight*smoothstep(.82,.988,abs(glossNormal.z));
      float broad=max(dot(clearcoatSpecularIndirect,vec3(.2126,.7152,.0722))-.004,0.);
      clearcoatSpecularIndirect*=mix(1.,1./(1.+broad*128.),face);
      reflectedLight.indirectSpecular*=mix(1.,.21,face);
    `).replace('#include <opaque_fragment>',`
      outgoingLight*=1.-min(.56,.39*mirror);
      outgoingLight+=vec3(.0049,.0048,.00477)*silver;
      #include <opaque_fragment>
    `)
  }
  return finish
}
export function roundwounds(unit){
  const material=new T.MeshStandardMaterial({name:'Sugi_Nickel_Roundwounds',color:0xbbb9b2,
    metalness:.84,roughness:.258})
  material.onBeforeCompile=shader=>{
    const vars='varying vec2 winding;\n'
    shader.vertexShader=vars+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      winding=vec2(position.y*${(1/unit).toFixed(1)},atan(normal.x,normal.z));
    `)
    shader.fragmentShader=vars+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      float turns=winding.x*2.37;
      float detail=1.0-smoothstep(.25,1.08,fwidth(turns));
      float ridge=sin(turns*6.283185+winding.y);
      roughnessFactor+=.09*detail*ridge;
      diffuseColor.rgb*=.94+detail*.34*ridge;
    `)
  }
  return material
}
