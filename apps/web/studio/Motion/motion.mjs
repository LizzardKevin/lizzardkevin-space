import {projector} from './projector.mjs'
import {matrix} from './matrix.mjs'

// Caller focuses the label camera before open(), and supplies its live machine
// state once per frame. This module owns its input, including IME and Escape.
export function bindMotion(a,hand,spec){
  const holo=projector(a,hand,spec.controls.screens.T)
  const displays=matrix(a,hand)
  return {
    open:holo.open,cancel:holo.cancel,submit:holo.submit,
    get active(){return holo.active},
    get editing(){return holo.editing},
    get input(){return holo.input},
    tick(now,dt,{loaded=-1,side='A',hover=-1,hoverSide,selected=-1,previewSide='A',progress=0,moving=false,browsing=false,content}={}){
      holo.tick(now,dt)
      return displays.tick(now,{loaded,side,hover,hoverSide,selected,previewSide,progress,moving,browsing,content})
    },
    dispose(){holo.dispose()}
  }
}
