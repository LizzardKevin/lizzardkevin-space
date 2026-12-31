import {freshWear} from '../materials/wear.mjs'
import {spec} from './catalogue.mjs'

export const $=id=>document.getElementById(id)
export function notice(message){$('status').textContent=message}
export function ui(update,aim) {
  const active={...freshWear(),...spec.preset,bow:1.65,stand:1.12,lineBase:1,ceramic:.60,pointHeat:.78,hold:.34,fall:.57}
  const lens={
    yaw:30,pitchDeg:28.5,roll:0,fov:35,distance:.92,shiftX:0,shiftY:0,follow:true,
    reachX:12.5,reachY:15.5,lag:.5,spring:.26,breatheYaw:.75,breathePitch:.4,breathePeriod:14,
    warp:-.025,vignette:0,glow:.10,sharp:.10,chroma:1,contrast:1,warmth:0,grain:.05
  }
  window.addEventListener('keydown',e=>{
    if(e.code!=='Space'||e.repeat||e.target.closest?.('input,textarea,button,a,[contenteditable]'))return
    const pos=aim()
    if(lens.follow&&pos){lens.yaw=pos.yaw;lens.pitchDeg=pos.pitch}
    lens.follow=!lens.follow
    update()
  })
  return {lens,active}
}
