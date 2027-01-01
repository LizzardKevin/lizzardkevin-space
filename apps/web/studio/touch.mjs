import './shell.mjs'
import entryInk from '../src/mobile/entry-ink.woff2?url'
import * as touch from '../src/mobile/studioSession.ts'
import { start } from './Web/main.mjs'
import str from './Bass/coat.mjs?phone'
import sugi from './Sugi/grain.mjs?phone'
// WebKit fetches both sources when two overlapping faces are registered
// during startup. The free-text printer is the first place that needs
// characters outside the fixed labels. Keep the existing font family so
// the canvas and native input agree while typing.
function install(url){
  const face=new FontFace('SPACE Ink','url("'+url+'")')
  document.fonts.add(face)
  return face.load()
}
let complete
function allGlyphs(){
  return complete??=install(import.meta.env.BASE_URL+'fonts/space-ink/SPACE-Ink.woff2')
}
const ink=install(entryInk).catch(allGlyphs)
function focusLabel(e){
  if(!(e.target instanceof HTMLInputElement))return
  document.removeEventListener('focusin',focusLabel)
  void allGlyphs().catch(()=>{}) // Native font fallback still accepts input offline.
}
document.addEventListener('focusin',focusLabel)
start({str,sugi},touch,ink).catch(error=>{
  touch.fail()
  console.error(error)
})
