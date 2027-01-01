import * as T from 'three'
import {assemble} from '../Web/assemble.mjs'
import {batch} from '../Bass/form.mjs'
import {MM} from '../Bass/placement.mjs'
import {makeBody} from './body.mjs'
import {makeNeck} from './neck.mjs'
import {bridgeWork,wireSet} from './bridge.mjs'
import {printTexture,shellLayers} from './marks.mjs'

import {clearFinish} from './finish.mjs'

export function createSugi(skin,pause){return assemble(buildSugi(skin),pause)}
function* buildSugi(atlasURL){
  const instrument=new T.Group()
  instrument.name='Sugi_NB5E_DK_Wraith_Fire'
  instrument.userData.pickups='HH'
  const atlas=new T.Texture()
  atlas.name='Sugi_Burl_Maple_Ebony'
  atlas.colorSpace=T.SRGBColorSpace
  atlas.anisotropy=8
  const ready=typeof Image==='undefined'?Promise.resolve():new Promise((resolve,reject)=>{
    const image=new Image()
    image.onload=()=>{atlas.image=image;atlas.needsUpdate=true;resolve()}
    image.onerror=()=>reject(Error('无法读取 Sugi 黑木纹和树脂材质'))
    image.src=atlasURL
  })
  const make=(name,settings)=>{
    const mat=settings.isMaterial?settings:new T.MeshStandardMaterial({name:'Sugi_'+name,vertexColors:!settings.map,...settings})
    return batch(instrument,'Sugi_'+name,mat,MM)
  }
  const parts={
    varnish:make('Wraith_Fire',clearFinish(atlas,MM)),
    burl:make('HH_Covers',new T.MeshPhysicalMaterial({name:'Sugi_HH_Covers',map:atlas,roughness:.365,metalness:.022,specularIntensity:.31})),
    maple:make('Laminated_Maple',{map:atlas,roughness:.34}),
    board:make('Ebony',{map:atlas,roughness:.55}),
    ink:make('Bone',{roughness:.36}),
    chrome:make('Black_Nickel',{metalness:.924,roughness:.195}),
    frets:make('Fretwire',{metalness:.83,roughness:.255}),
    rim:make('Purfling',{roughness:.31,metalness:.13}),
    black:make('Controls',{roughness:.345,metalness:.16}),
    pearl:make('Abalone',new T.MeshPhysicalMaterial({name:'Sugi_Pearl',vertexColors:true,roughness:.25,metalness:.31,
      iridescence:.71,iridescenceIOR:1.39,iridescenceThicknessRange:[168,395],iridescenceThicknessMap:shellLayers()})),
    print:make('Marks',{roughness:.41,map:printTexture(),alphaTest:.105,alphaToCoverage:true})
  }
  yield
  for(const build of [makeBody,makeNeck,bridgeWork]){
    build(parts)
    yield
  }
  for(const b of Object.values(parts)){b.finish();yield}
  return {instrument,ready,...wireSet(instrument)}
}
