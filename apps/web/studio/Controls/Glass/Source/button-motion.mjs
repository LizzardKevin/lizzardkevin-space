// Normalised inward travel. Zero is the retaining stop, one the switch stop.
// Leave a little travel on both detents for the return spring to settle.
const preload=.32, pressed=.92
const clamp=x=>Math.max(0,Math.min(1,x))

export function bindButton(button,reduced,paint,travel){
  const dial=button.name==='K_Dial'
  const axis=button.name.startsWith('Q')?'z':'x'
  const rest=button.position[axis]
  const stroke=travel??Math.abs(button.userData.pressDeltaGLB[axis==='z'?2:0])
  let hovered=false,held=false,pending=false,until=-Infinity,lifted=-Infinity
  let x=0,v=0,last=0
  function pose(value){
    if(value===last)return false
    last=value
    if(dial){
      // The volume wheel only turns on its bearing. Hover changes the light.
      paint(value,0)
    }else{
      button.position[axis]=rest-stroke*value
      const pressure=clamp((value-preload)/(pressed-preload))
      paint(clamp(value/preload)*(1-pressure),pressure)
    }
    return true
  }
  function hover(on){hovered=on}
  function start(now){
    // A tap that fits between two slow frames still gets a visible stroke.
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
    if(!held&&now-lifted>.032)start(now)
  }
  function tick(now,dt,automatic=0){
    const down=held||pending||now<until
    pending=false
    if(dial){
      const light=Number(hovered||held)
      if(reduced||last===light)return pose(light)
      const remaining=(last-light)*Math.exp(-28*dt)
      return pose(Math.abs(remaining)<.001?light:light+remaining)
    }
    const target=down?pressed:hovered?preload:0
    if(reduced)return pose(Math.max(target,pressed*clamp(automatic)))
    if(x!==target||v!==0){
      // The force on the switch is stiffer than the initial preload.
      // Retain velocity on reversal and never draw beyond either hard stop.
      const damping=down?28:20,frequency=down?49:40
      const a=x-target,b=(v+damping*a)/frequency
      const t=Math.max(0,dt),decay=Math.exp(-damping*t)
      const c=Math.cos(frequency*t),s=Math.sin(frequency*t)
      const dx=decay*(a*c+b*s)
      x=target+dx
      v=frequency*decay*(b*c-a*s)-damping*dx
      if(x<0){x*=-.2;v*=-.2}
      if(Math.abs(x-target)<.0006&&Math.abs(v)<.025){x=target;v=0}
    }
    return pose(clamp(x+(1-x)*automatic))
  }
  return {hover,depress,pulse,tick,dispose(){pose(0)}}
}
