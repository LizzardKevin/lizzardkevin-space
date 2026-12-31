// Lift and rear pivot distances are in mm. Positive spring travel sinks
// the cap, negative travel lifts it towards the pointer.
const selector={axis:'z',lift:2.5,flare:.14,squash:.064}
const transport={axis:'x',lift:1.65,flare:.092,squash:.095}
const deck={axis:'x',lift:.72,pivot:4.25,flare:.045,squash:.108}
const dial={axis:'x',lift:1.55,pivot:13.19,flare:.036,squash:.078}
const profiles={
  Q_Knob1:selector,Q_Knob2:selector,Q_Knob3:selector,
  T_Confirm:{axis:'x',lift:2.2,flare:.092,squash:.105},
  K_Play:transport,K_Next:transport,
  K_Dial:dial,
  VP_Flip:deck,VP_Eject:deck
}

// One signed spring keeps its momentum when the pointer changes direction.
// The caller owns the frame clock (seconds) and all rotary detents.
export function bindButton(button,reduced,paint,travel){
  const profile=profiles[button.name]
  const {axis,lift,pivot,flare,squash}=profile
  const origin=button.position.clone(),base=button.scale.clone()
  // Keep the dial bearing and the rear edges of both ray-picked drive keys
  // fixed when lifting. Moving the rear away would lose a stationary pointer.
  const extension=pivot ? lift/pivot : .032
  const stroke=profile===dial ? .001*pivot*squash : travel??Math.abs(button.userData.pressDeltaGLB[axis==='z'?2:0])
  let hovered=false,held=false,pending=false,until=-Infinity,lifted=-Infinity
  let x=0,v=0,last=0
  function pose(depth){
    if(depth===last)return false
    last=depth
    const up=Math.max(0,-depth),down=Math.max(0,depth)
    const scale=button.scale
    const radial=1+flare*up-(profile===deck ? .018 : .034)*down
    scale.copy(base).multiplyScalar(radial)
    // The two stacked drive keys have only a 1 mm seam between them.
    if(profile===deck)scale.y=base.y*(1+.012*up-.026*down)
    scale[axis]=base[axis]*(1+extension*up-squash*down)
    button.position[axis]=origin[axis]+.001*lift*up-stroke*down
    paint(up,down)
    return true
  }
  function hover(on){hovered=on}
  function start(now){
    // Even if a quick tap fits between two slow frames, show one stroke.
    pending=true
    until=now+.105
  }
  function depress(on,now){
    if(held===on)return
    held=on
    if(on)start(now)
    else lifted=now
  }
  function pulse(now){
    // A click immediately after release must not restart its physical stroke.
    if(!held&&now-lifted>.032)start(now)
  }
  function tick(now,dt,automatic=0){
    const down=held||pending||now<until
    pending=false
    const target=down?1:hovered?-1:0
    if(reduced){
      return pose(down||automatic>0 ? .58 : hovered ? -.25 : 0)
    }
    if(x!==target||v!==0){
      // Closed-form damped oscillator. Seat quickly, then ease back against
      // the return spring without overshooting the mechanical end stop.
      const damping=down?48:29,frequency=down?37:24
      const a=x-target,b=(v+damping*a)/frequency
      const t=Math.max(0,dt),decay=Math.exp(-damping*t)
      const c=Math.cos(frequency*t),s=Math.sin(frequency*t)
      const dx=decay*(a*c+b*s)
      x=target+dx
      v=frequency*decay*(b*c-a*s)-damping*dx
      if(x>=1){x=1;v=0}
      if(Math.abs(x-target)<.001&&Math.abs(v)<.025){x=target;v=0}
    }
    return pose(Math.max(-1.06,Math.min(1,x+(1-x)*automatic)))
  }
  return {hover,depress,pulse,tick,dispose(){pose(0)}}
}
