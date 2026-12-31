import * as T from 'three'
import {bindIDBadge} from './id-badge.mjs'
import {memoryType} from './memory-type.mjs'
import {memoryPlane} from './memory-plane.mjs'

export function bindIDSticker(a,fx){
  const badge=bindIDBadge(a)
  let caption,layout,openedAt=0
  function language(){
    if(!caption)return
    const en=document.documentElement.lang==='en',phone=!!a.turnCabinet
    const lines=en?[phone?'Tap to type. Tap Done.':'Tap to type. Press Enter.','Print with the orange key.']
      :[phone?'点屏输入，点「完成」':'点屏输入，回车确认','按橙键打印专属标签']
    caption.write(lines,en?88:119,84,139)
    caption.words.textContent=lines.join(en?' ':'。')
  }
  function close(){
    if(!caption?.text.visible)return false
    caption.dust.release()
    caption.text.visible=false;caption.words.hidden=true
    a.invalidate()
    if(a.touch)fx.space.silence()
    return true
  }
  function toggle(){
    fx.play('touch',{gain:.63,pan:.4})
    if(close())return
    if(!caption){
      caption=memoryType(a,'T_IDMemory','printer-memory',1120,312,101)
      layout=memoryPlane(a,caption.text,badge.sticker,'printer')
      language()
    }
    openedAt=performance.now()
    caption.reveal.value=a.reduced?1.04:0
    caption.text.visible=true;caption.words.hidden=false
    layout()
    a.invalidate()
  }
  function tick(now,dt){
    let dirty=badge.tick(now,dt)
    if(!caption)return dirty
    if(caption.dust.tick(now))dirty=true
    if(caption.text.visible){
      if(layout())dirty=true
      if(caption.reveal.value<1.04){
        caption.reveal.value=1.04*T.MathUtils.smoothstep(now-openedAt,0,660)
        dirty=true
      }
    }
    return dirty
  }
  function active(e){if(!e.detail)close()}
  window.addEventListener('studio-active',active)
  window.addEventListener('studio-language',language)
  window.addEventListener('studio-directory',close)
  window.addEventListener('studio-select',close)
  document.addEventListener('shot',close)
  return {hit:badge.hit,hover:badge.hover,close,toggle,tick,get open(){return !!caption?.text.visible},dispose(){
    window.removeEventListener('studio-active',active)
    window.removeEventListener('studio-language',language)
    window.removeEventListener('studio-directory',close)
    window.removeEventListener('studio-select',close)
    document.removeEventListener('shot',close)
    caption?.dispose();badge.dispose()
  }}
}
