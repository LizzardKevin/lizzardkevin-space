// Integrate the turn of the path rather than aiming at the last pointer
// coordinate. A slow circle changes the grip even if it returns to its start.
export function wrist(x,y,span){
  let px=x,py=y,heading,angle=0
  const step=Math.max(3,Math.min(8,span*.006))
  return (u,v)=>{
    const dx=u-px,dy=v-py
    if(Math.hypot(dx,dy)>=step){
      const direction=Math.atan2(-dx,-dy)
      if(heading!==undefined){
        const change=direction-heading
        const arc=Math.atan2(Math.sin(change),Math.cos(change))
        // A straight reversal has no preferred direction of rotation.
        if(Math.abs(arc)<2.8)angle+=Math.max(-.65,Math.min(.65,arc))*.65
      }
      heading=direction
      px=u;py=v
    }
    return angle+Math.max(-1.15,Math.min(1.15,(u-x)*2.35/span))
  }
}
