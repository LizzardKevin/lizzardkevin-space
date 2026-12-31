// A damped spring measured in multiples of the case's resting lift.
// Integrate the exact response so a reversal keeps the incoming velocity.
export function sleeveMotion(){
  let height=0,speed=0
  function advance(goal,dt){
    const decay=goal?9.85:12.4,frequency=goal?18.6:19.1
    const a=height-goal,b=(speed+decay*a)/frequency
    const t=frequency*dt,attenuation=Math.exp(-decay*dt)
    const sin=Math.sin(t),cos=Math.cos(t)
    const d=attenuation*(a*cos+b*sin)
    height=goal+d
    speed=frequency*attenuation*(b*cos-a*sin)-decay*d
    if(height<0&&goal){
      // Re-entry on the last millimetre of a falling sleeve.
      height=0;speed=Math.max(0,-.42*speed)
    }else if(height<0){
      // The bottom of the box lands on a rigid shelf. Reflect only the
      // velocity at contact, then use the time left in this frame.
      const hit=(Math.atan2(b,a)+Math.PI*.5)/frequency
      const rebound=.42*frequency*Math.hypot(a,b)*Math.exp(-decay*hit)
      const tail=dt-hit
      height=Math.exp(-decay*tail)*Math.sin(frequency*tail)*rebound/frequency
      speed=Math.exp(-decay*tail)*Math.cos(frequency*tail)*rebound-decay*height
    }
    if(Math.abs(height-goal)<.0014&&Math.abs(speed)<.035){height=goal;speed=0}
  }
  return {
    get height(){return height},
    reset(){height=speed=0},
    // Both titles on a spine share a case. A short impulse acknowledges
    // crossing the printed diagonal without retracting the entire case.
    changeSide(){if(height>.75&&speed<4.2)speed=Math.min(4.2,speed+3.8)},
    step(goal,dt,reduced){
      if(height===goal&&speed===0)return false
      if(reduced){height=goal;speed=0}
      else {
        // Keep the next impact inside one half-period after a stalled frame.
        for(let t=Math.min(dt,1);t>0;t-=.09)advance(goal,Math.min(.09,t))
      }
      return true
    }
  }
}
