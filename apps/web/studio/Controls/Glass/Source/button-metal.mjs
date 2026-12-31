import {Float32BufferAttribute,Mesh,MeshPhysicalMaterial,Vector3} from 'three'

// Tool marks stay in part coordinates as the selectors rotate. Modulate the
// roughness of the reflection and fade out each spacing below pixel size.
const tooling=`
  varying vec3 cutMM;
  float toolMarks(float p){
    vec2 seed=fract((floor(p)+vec2(0.,1.))*.1031);
    seed*=seed+33.33;
    seed=fract(seed*(seed+seed));
    float phase=fract(p);
    return (mix(seed.x,seed.y,phase*phase*(3.-2.*phase))-.5)
      *(1.-smoothstep(.38,1.24,fwidth(p)));
  }
`
function metal(orange,finish){
  const flat=finish==='brush',turn=finish==='turn'
  const m=new MeshPhysicalMaterial({
    color:orange?0xff702e:0xdce0e3,
    metalness:orange ? .78 : .88,
    roughness:finish==='edge' ? .20 : turn ? .355 : .305,
    clearcoat:orange ? .18 : .09,clearcoatRoughness:.28,
    anisotropy:flat ? .46 : turn ? .65 : 0
  })
  m.name=(orange?'Orange anodised':'Silver')+' / '+finish
  if(finish==='edge'||finish==='grip')return m
  const coordinate=flat?'cutMM.y+cutMM.z*.0015':'length(cutMM.xy)'
  m.customProgramCacheKey=()=>'SPACE / machined '+finish
  m.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 cutMM;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncutMM=position*1000.;')
    s.fragmentShader=tooling+s.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      float uCut=${coordinate};
      float grain=(toolMarks(uCut*4.9)*.41+toolMarks(uCut*11.3)*.89
        +toolMarks(uCut*22.1)*.55)*${flat?'.86':'.57'};
      roughnessFactor=clamp(roughnessFactor+.17*grain,.17,.49);
    `).replace('#include <opaque_fragment>',`
      outgoingLight*=1.+.19*grain;
      #include <opaque_fragment>
    `)
    if(turn){
      // The tool ran in concentric circles. Orient the specular lobe along
      // their radius, including at pixels between the triangular fan vertices.
      const varying='varying vec3 radial;\n'
      s.vertexShader=varying+s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nradial=normalMatrix*vec3(position.xy,0.)*1000.;')
      s.fragmentShader=varying+s.fragmentShader.replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec3 across=radial-normal*dot(radial,normal);
        if(dot(across,across)<1e-6)across=cross(normal,abs(normal.y)<.9?vec3(0,1,0):vec3(1,0,0));
        tbn[0]=normalize(across);
        tbn[1]=cross(normal,tbn[0]);
      `)
    }
  }
  return m
}

// These two switch faces lie in the YZ plane. The brushing follows Z, so the
// broad axis of the specular lobe runs across the strokes, towards local Y.
export function brushedKey(cap){
  const g=cap.geometry
  if(!g.hasAttribute('tangent')){
    const normals=g.getAttribute('normal'),tangents=new Float32Array(normals.count*4)
    const n=new Vector3(),axis=new Vector3()
    for(let i=0;i<normals.count;i++){
      n.fromBufferAttribute(normals,i).normalize()
      if(Math.abs(n.y)>.995)axis.set(1,0,0)
      else axis.set(0,1,0)
      axis.addScaledVector(n,-axis.dot(n)).normalize().toArray(tangents,i*4)
      tangents[i*4+3]=1
    }
    g.setAttribute('tangent',new Float32BufferAttribute(tangents,4))
  }
  cap.material=metal(cap.name==='VP_Eject_Cap','brush')
}

export function bindSelectorMetal(find){
  const restore=[]
  const use=(part,m,geometry=part.geometry)=>{
    const old=part.material,prior=part.geometry
    part.geometry=geometry
    part.material=m
    restore.push(()=>{part.geometry=prior;part.material=old;m.dispose()})
  }
  // All three stems share the same axis, radius and 15 mm front datum.
  // Reuse the machined flutes and chamfers, including the recessed core.
  for(const id of ['Q_Knob1','Q_Knob2']){
    use(find(id+'_Face'),metal(false,'turn'))
    use(find(id+'_Grip'),metal(false,'grip'))
  }
  const confirm=find('Q_Knob3')
  use(find('Q_Knob3_Face'),metal(true,'turn'),find('Q_Knob1_Face').geometry)
  for(const suffix of ['Grip','Core','Rim']){
    const m=metal(true,suffix==='Rim'?'edge':'grip')
    const part=new Mesh(find('Q_Knob1_'+suffix).geometry,m)
    part.name='Q_Knob3_'+suffix
    confirm.add(part)
    restore.push(()=>{part.removeFromParent();m.dispose()})
  }
  const printCap=new MeshPhysicalMaterial({
    name:'Orange satin ABS / print',color:0xff702e,metalness:0,roughness:.435,
    ior:1.49,specularIntensity:.84,clearcoat:.045,clearcoatRoughness:.38
  })
  use(find('T_ConfirmCap'),printCap)
  return ()=>{for(const undo of restore)undo()}
}
