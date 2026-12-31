import * as T from 'three'

// Carry.glb has the printed azimuth baked into the vertices. The group pivot
// stays at the centre of thickness, including the USB key's projecting plug.
const V = T.Vector3
const {clamp, degToRad} = T.MathUtils
const smooth = t => t*t*(3-2*t)
const nearestAngle = (from,to) => from+Math.atan2(Math.sin(to-from),Math.cos(to-from))
const floorY = -.022
// 29.55 mm of seated USB plus the swept radius of a loose card.
const outside = .059
const trayX = .33867199, trayZ = -.07886867, postX = trayX + .015
const transferY = .41525, laneX = .324, overY = .46
const left = -.216, right = .44, front = .15, clearX = .028, near = .023

// Each region is convex, expanded for a rotating 39.64 mm key. The extra
// distance at the left clears the headphone cable and plug on the table.
function regions(p) {
  return (p.x <= left ? 1 : 0) | (p.x >= right ? 2 : 0) |
    (p.z >= front ? 4 : 0) | (p.x >= clearX && p.z >= near ? 8 : 0) |
    (p.y >= overY && p.x >= .24 ? 16 : 0) | (p.y >= .53 ? 32 : 0)
}
function project(point, floor) {
  const p = point.clone()
  p.y = floor ? floorY : Math.max(.004, p.y)
  if (p.y>.065 && p.y<overY && p.x>=clearX && p.x<right) p.z=Math.max(.035,p.z)
  // In the overhead tray view the pointer travels above the handle. At
  // other angles pass through a free column in front of or beside the case.
  if (regions(p)&15 || (!floor && p.y>=overY && p.x>=.24)) return p
  const candidates = [
    new V(left,p.y,p.z), new V(right,p.y,p.z), new V(p.x,p.y,front),
    new V(Math.max(clearX,p.x),p.y,Math.max(near,p.z))
  ]
  if (!floor && p.y>=overY) candidates.push(new V(.24,p.y,p.z))
  return candidates.reduce((a,b) => p.distanceToSquared(a) < p.distanceToSquared(b) ? a : b)
}
// For a move between disjoint regions, pass the front edge before turning.
// Carry the pointer height through the corner wherever the chassis allows.
function waypoint(p, target) {
  const a = regions(p), b = regions(target)
  if (a & b) return target
  if (!(a & 4)) return new V(p.x, a & 15 ? target.y : p.y, front)
  return new V(target.x,target.y,front)
}

function footprint(card, p, yaw) {
  const a = degToRad(card.angle) + yaw
  const c = Math.cos(a), s = Math.sin(a)
  const u = card.sizeMM[0]/2000, v = card.sizeMM[1]/2000
  return {p,yaw,c,s,u,v,rx:Math.abs(c)*u+Math.abs(s)*v,rz:Math.abs(s)*u+Math.abs(c)*v}
}
function overlaps(a,b) {
  const x = b.p.x-a.p.x, z = b.p.z-a.p.z
  const c = Math.abs(a.c*b.c+a.s*b.s), s = Math.abs(a.c*b.s-a.s*b.c)
  const gap = .00045
  return Math.abs(x*a.c-z*a.s) < a.u + b.u*c + b.v*s + gap &&
         Math.abs(x*a.s+z*a.c) < a.v + b.u*s + b.v*c + gap &&
         Math.abs(x*b.c-z*b.s) < b.u + a.u*c + a.v*s + gap &&
         Math.abs(x*b.s+z*b.c) < b.v + a.u*s + a.v*c + gap
}
function trayFits(f) {
  const x = Math.abs(f.p.x-trayX)+f.rx, z = Math.abs(f.p.z-trayZ)+f.rz
  if (x > .03265 || z > .07265 || Math.hypot(Math.max(0,x-.03),Math.max(0,z-.07)) > .00265) return false
  // Check the whole lateral passage below the handle, not just its endpoint.
  const dz = .05-Math.abs(f.p.z-trayZ)
  if (Math.abs(dz) > f.rz+.0083 || f.p.x+f.rx < postX-.0083) return true
  const d = f.p.z < trayZ ? -dz : dz
  for (let dx = postX-f.p.x; dx < f.rx+.0083; dx += .0005) {
    const u = Math.max(0, Math.abs(dx*f.c-d*f.s)-f.u)
    const v = Math.max(0, Math.abs(dx*f.s+d*f.c)-f.v)
    if (u*u+v*v < .0083**2) return false
  }
  return true
}

// A floor position can be arbitrary. In the tray keep a feasible return
// position for each absent piece so the last one can always be put back.
function landing(items, item, mode, point) {
  const fixed = items.filter(o => o!==item && o.home.mode===mode).map(o => o.home)
  if (mode==='floor') return nearest(item,mode,point,fixed)
  const loose = items.filter(o => o!==item && o.home.mode==='floor')
  const wanted = nearest(item,mode,point,fixed)
  const occupied = [...fixed,wanted]
  const parked = []
  // Only relocate *empty* return positions. A piece already in the tray or
  // loaded in a socket keeps its exact spot. No other node is moved.
  for (const o of loose) {
    const available = f => !occupied.some(b => overlaps(f,b))
    const space = available(o.tray) ? o.tray : vacancies(o).find(available)
    if (!space) return nearest(item,mode,point,[...fixed,...loose.map(m=>m.tray)])
    parked.push(space)
    occupied.push(space)
  }
  loose.forEach((o,i) => { o.tray = parked[i] })
  return wanted
}
// Edge-first packing for future returns. The 40 mm pitch leaves clearance
// between two 39.64 mm USB bodies, including their loops.
function vacancies(item) {
  if (item.spaces) return item.spaces
  const spaces = []
  const angle = degToRad(item.card.angle)
  const upright = Math.round(angle/Math.PI)*Math.PI-angle
  for (const yaw of [upright,upright+Math.PI/2]) {
    const f = footprint(item.card,new V(),yaw)
    const width = .0322-f.rx, depth = .0722-f.rz
    for (const z of [-depth,depth,-.0201,.0201,0,-.038,.038,-.027,.027]) {
      for (const x of [-width,width,0,-width/2,width/2]) {
        const p = new V(trayX+x,item.card.center[1],trayZ+z)
        const slot = {...f,p,mode:'tray'}
        if (trayFits(slot)) spaces.push(slot)
      }
    }
  }
  return item.spaces = spaces
}
function nearest(item, mode, point, others) {
  const tray = mode === 'tray'
  const p = tray ? point.clone() : project(point,true)
  p.y = tray ? item.card.center[1] : floorY + item.card.sizeMM[2]/2000
  const yaw = tray ? 0 : item.restYaw
  const f = footprint(item.card,p,yaw)
  if (tray) {
    p.x = clamp(p.x,trayX-.03265+f.rx,trayX+.03265-f.rx)
    p.z = clamp(p.z,trayZ-.07265+f.rz,trayZ+.07265-f.rz)
  }
  const x = p.x,z = p.z
  const fits = () => (tray ? trayFits(f) : regions(p)) && !others.some(o => overlaps(f,o))
  if (fits()) return {...f,mode}
  // Closest free point, preserving the exact requested point when possible.
  let best = tray ? item.tray : null
  let dist = best ? best.p.distanceToSquared(p) : Infinity
  const step = tray ? .001 : .002
  const dx = tray ? .03265-f.rx : .13, dz = tray ? .07265-f.rz : .13
  const cx = tray ? trayX : x, cz = tray ? trayZ : z
  for (let i = Math.ceil((cx-dx-x)/step); i <= (cx+dx-x)/step; i++) {
    if ((i*step)**2 >= dist) continue
    p.x = x+i*step
    for (let j = Math.ceil((cz-dz-z)/step); j <= (cz+dz-z)/step; j++) {
      const r = (i*i+j*j)*step*step
      if (r >= dist) continue
      p.z = z+j*step
      if (fits()) {
        best = {...f,p:p.clone(),mode}
        dist = r
      }
    }
  }
  return best
}

function pose(item, p, yaw, pitch=0, roll=0) {
  item.node.position.copy(p)
  // The print turns in its own plane. A wrist tilt always faces the viewer,
  // including on the two keys lying almost upside down in the tray.
  item.node.rotation.set(pitch,yaw,roll,'ZXY')
}
const portal = home => home.mode === 'tray'
  ? new V(laneX,overY,home.p.z)
  : new V(home.p.x,.046,home.p.z)
const ramp = (x,start,end) => smooth(clamp((x-start)/(end-start),0,1))

function tween(item, end, seconds, yaw, bank=0) {
  const start = item.next.clone(), angle = item.yaw
  const p = new V()
  const {x:rx,z:rz} = item.rotation
  item.queue.push({seconds, run(t) {
    const u = smooth(t), lift = Math.sin(Math.PI*u)
    p.lerpVectors(start,end,u)
    pose(item,p,angle+(nearestAngle(angle,yaw)-angle)*u,rx*(1-u)+bank*lift,rz*(1-u)-bank*.55*lift)
  }})
  item.next.copy(end)
  item.yaw = yaw
  item.rotation.set(0,0,0)
}
function travel(item, target, yaw) {
  for (;;) {
    const end = waypoint(item.next,target)
    const d = end.distanceTo(item.next)
    if (d > 0 || item.yaw !== yaw || item.rotation.lengthSq() > 0)
      tween(item,end,.04+Math.min(.32,d*.73),yaw,Math.min(.28,d*1.8))
    if (end === target) break
  }
}

// Clear the neighbours first. Overlap the vertical and lateral strokes so
// the wrist rounds the bends without rotating beneath the 425 mm handle.
function rim(item, home, placing) {
  const x = home.p.x, dx = Math.abs(laneX-x)
  const startY = item.next.y, rot = item.rotation.clone()
  const exit = portal(home)
  const p = home.p.clone()
  const start = placing ? 0 : .043
  const across = Math.min(1,dx/.013)*.057+dx*1.18
  const rise = Math.max(placing ? 0 : .062,start+across-.019)
  const seconds = rise + (placing ? .124 : .105)
  item.queue.push({seconds, run(t) {
    const s = (placing ? 1-t : t)*seconds
    const lift = placing ? 1 : ramp(s,0,.068)
    const progress = ramp(s,rise,seconds)
    const side = ramp(s,start,start+Math.max(.035,across))
    p.y = startY+(transferY-startY)*lift+(overY-transferY)*progress
    p.x = x+(laneX-x)*side
    if (p.y<transferY) p.x = Math.max(p.x,.3058+home.rx)
    pose(item,p,home.yaw,rot.x*(1-lift),rot.z*(1-lift))
  }})
  item.next.copy(placing ? home.p : exit)
  if (placing) item.next.y = transferY
  item.rotation.set(0,0,0)
}
function lift(item) {
  if (item.home.mode === 'tray') rim(item,item.home,false)
  else tween(item,portal(item.home),.118,item.home.yaw)
}

// From the tray the first cubic passes above the handle and clears the row
// of sleeves before turning. The second joins it tangentially, ending square
// to the port. A key coming from a side goes around the nearest front corner.
function flight(item, base, backwards) {
  const start = base.p
  const dock = new V(...item.card.path[4])
  const fromTop = base.tray
  const knee = new V(.283,.449,.13)
  const a = new V(.324,.524,start.z), b = new V(.324,.502,.046)
  const c = fromTop ? knee.clone().addScaledVector(knee.clone().sub(b),1.56) :
    new V(start.x,Math.max(.127,start.y+.052),Math.max(start.z,.172))
  const d = new V(dock.x,dock.y,.191)
  const first = new T.CubicBezierCurve3(start,a,b,knee)
  const second = new T.CubicBezierCurve3(fromTop ? knee : start,c,d,dock)
  const split = fromTop ? 1/2.56 : 0
  const pos = new V(), r = item.rotation.clone()
  const dur = fromTop ? .88 : .244+Math.min(.53,start.distanceTo(dock)*.93)
  item.queue.push({seconds:dur*(backwards ? .9 : 1), run(t) {
    const time = backwards ? 1-t : t
    const u = .34*time+.66*smooth(time)
    if (u < split) first.getPoint(u/split,pos)
    else second.getPoint((u-split)/(1-split),pos)
    const v = ramp(u,.02,.91), k = Math.sin(Math.PI*v)
    const turn = Math.sin(Math.PI*2*v)*k
    const drift = item.card.kind==='sd' ? .17 : .095
    const pitch = k*.61+turn*drift+(backwards ? 0 : r.x*(1-v))
    const roll = (backwards ? .26 : -.29)*k+turn*.18+(backwards ? 0 : r.z*(1-v))
    pose(item,pos,base.yaw+(item.align-base.yaw)*v+drift*turn,pitch,roll)
  }})
  item.next.copy(backwards ? start : dock)
  item.yaw = backwards ? base.yaw : item.align
  item.rotation.set(0,0,0)
}
function approach(p) {
  // Keep the entire curve in front of the apparatus, including the cable.
  return new V(p.x,p.y,Math.max(p.z,front))
}
function insert(item) {
  // Choose the shortest wrist turn even after a tight tray placement.
  item.align = nearestAngle(item.yaw,-item.print)
  const base = item.next.clone()
  const tray = base.x === laneX && base.y === overY && base.z < 0
  if (!tray && base.z < front && (base.x < clearX || base.z < near))
    travel(item,approach(base),item.yaw)
  // A guided release continues toward the port. Replaying the automatic
  // flight here would first carry a correctly aimed plug away from the slot.
  if (item.guided && !tray) {
    // A fast push may come from the side, behind the tip of the other
    // device. Clear it along +Z before sliding across to the target axis.
    const offAxis = Math.hypot(item.next.x-item.guide.x,item.next.y-item.guide.y)>.003
    if (offAxis && item.next.z<outside)
      tween(item,item.next.clone().setZ(outside),.055,item.yaw)
    if (offAxis || item.next.z>outside+.006) {
      const distance = item.next.distanceTo(item.exit)
      tween(item,item.exit,clamp(.07+distance*.49,.09,.31),item.align)
    }
    const gap = item.next.distanceTo(item.guide)
    const turn = Math.max(Math.abs(item.align-item.yaw),item.rotation.length())
    if (gap>.00001 || turn>.001)
      tween(item,item.guide,clamp(.035+gap*.55+turn*.045,.05,.36),item.align)
  } else flight(item,{p:item.next.clone(),yaw:item.yaw,tray},false)
  seat(item,item.guided && !tray ? .135 : .184)
}
function seat(item,seconds) {
  const end = new V(...item.card.final)
  tween(item,end,seconds,item.align)
  item.queue.at(-1).hit = .42
  // A small detent recoil, always outward so the plug never over-travels.
  tween(item,end.clone().add(new V(0,0,.00285)),.052,item.align)
  tween(item,end,.081,item.align)
}
// Vertical motion is solved at the actual contact times. There is no target
// plane on release: the falling object's x/z come from its last rendered pose.
// A neighbour can displace it only once the two have made contact.
function drop(item, home, onImpact, {free=false,cramped=false,obstacle=0}={}) {
  const tray = home.mode === 'tray', sd = item.card.kind==='sd'
  if (!free) {
    if (tray) {
      travel(item,portal(home),home.yaw)
      rim(item,home,true)
    } else travel(item,portal(home),home.yaw)
  }
  const start = item.next.clone(), p = start.clone(), r = item.rotation.clone()
  const height = start.y-home.p.y-obstacle, g = 9.81
  const yaw = item.yaw
  item.next.copy(home.p)
  item.yaw = home.yaw
  if (height<=1e-8) return

  const velocity = item.velocity
  const initial = free ? clamp(velocity.y*.38,-.85,0) : 0
  const speed = Math.sqrt(2*g*height+initial*initial)
  const fall = (initial+speed)/g
  const e = tray ? .34 : (sd ? .405 : .36)+.13*(1-ramp(height,.033,.21))
  const rebound = 2*speed*e/g, settle = rebound*e*.82
  const strength = Math.min(1,speed/2.32)
  const times = [fall,fall+rebound,fall+rebound+settle]
  const seconds = times[2]
  const sign = Math.sign(velocity.x) || (item.card.id===2 ? -1 : 1)
  let contact = 0
  item.queue.push({seconds, run(t) {
    const time = t*seconds
    while (contact<3 && time>=times[contact]) {
      onImpact(strength*e**contact)
      contact++
    }
    const u = Math.min(1,time/fall)
    const dt = contact ? time-times[contact-1] : time
    const duration = contact===1 ? rebound : settle
    const h = Math.max(0,contact ? g*.5*dt*(duration-dt) : height+initial*dt-g*dt*dt/2)
    const slide = ramp(time,fall,fall+rebound*.68)
    p.lerpVectors(start,home.p,slide)
    p.y = home.p.y+h+obstacle*(1-ramp(time,fall+rebound*.68,fall+rebound))
    const arc = Math.sin(Math.PI*(contact ? dt/duration : u))
    const pitch = contact ? (contact===1 ? -.22 : .074)*arc :
      r.x*(1-u)+(sd ? .38 : .23)*arc
    const roll = contact ? (contact===1 ? .28 : -.095)*arc*sign :
      r.z*(1-u)-sign*.22*arc
    // The full diagonal bounds the lowest corner during a bank. Flatten a
    // crowded approach before it crosses the top of a neighbour.
    const room = tray ? 0 : cramped ? ramp(h+obstacle,.009,.022) : 1
    const k = room*Math.min(1,h/(.022*Math.max(.001,Math.hypot(pitch,roll))))
    const turn = contact ? -.09*sign*arc : 0
    // A loose part retains its heading. Its remaining angular momentum
    // decays through the fall, without turning back to its original slot.
    const fraction = 1-(1-u)**2
    pose(item,p,yaw+(nearestAngle(yaw,home.yaw)-yaw)*fraction+k*turn,k*pitch,k*roll)
  }})
}

// Analytical spring response. Keeping the velocity on a change of direction
// is what makes a quick reversal different from a slow hand-off.
function spring(value, speed, goal, loss, frequency, dt) {
  const x = value-goal, a = Math.exp(-loss*dt)
  const c = Math.cos(frequency*dt), s = Math.sin(frequency*dt)/frequency
  const k = loss*loss+frequency*frequency
  return [goal + a*(x*c+(speed+loss*x)*s),a*(speed*c-(k*x+loss*speed)*s)]
}

function follow(item, dt, reduced) {
  const {node,aim,velocity,swing,hand,handSpeed,guided} = item
  // Rotation begins on entry. Stage the pull-in behind it so a passing
  // gesture can turn the nose without yanking the key out of the hand.
  if (guided) {
    item.approachTime+=dt
    const capture=ramp(item.approachTime,.042,.145)
    const target = item.blocked ? item.exit : item.guide
    aim.lerpVectors(item.pointer,target,capture)
    if (capture===1) aim.copy(target)
  }
  const p = node.position, r = node.rotation
  let pitch = r.x, yaw = r.y, roll = r.z
  const sd = item.card.kind==='sd'
  // Measure travel of the hand, not of the spring. A bounce on stopping
  // must not be interpreted as a new command to turn through 180 degrees.
  if (!guided && item.twist!=null) {
    item.heading=nearestAngle(yaw,item.gripYaw+item.twist)
  } else if (!guided && !reduced && dt>0) {
    const decay = Math.exp(-dt*22)
    handSpeed.multiplyScalar(decay).addScaledVector(hand.subVectors(aim,hand),(1-decay)/dt)
    const forward = handSpeed.y-handSpeed.z
    if (Math.hypot(handSpeed.x,forward)>.064) {
      const bearing = Math.atan2(-handSpeed.x,forward)
      item.heading = nearestAngle(yaw,bearing-item.print)
    }
  }
  hand.copy(aim)
  const tilt = reduced || guided ? 0 : sd ? .51 : .43
  // Distinct spring responses for the hand and wrist. The sleeve of the
  // heavier USB key lags a turn slightly longer than the flat SD card.
  const loss = reduced ? 42 : guided ? 29 : sd ? 24 : 22
  const frequency = reduced ? 1 : guided ? 20 : sd ? 35 : 32
  const wristLoss = guided || reduced ? 24 : sd ? 15 : 13
  const wristRate = guided || reduced ? 19 : sd ? 23 : 20
  const goalYaw = guided || !reduced || item.twist!=null ? item.heading : item.home.yaw
  for (let remaining=dt; remaining>0; remaining-=1/120) {
    const step = Math.min(remaining,1/120)
    const region = regions(p)
    let end = waypoint(p,aim)
    if ((region&16) && !(region&15) && aim.z>=near && aim.y<overY)
      end = new V(laneX,overY,Math.max(.19,aim.z))
    const next = item.next
    for (const axis of ['x','y','z']) {
      const distance = clamp(end[axis]-p[axis],-.105,.105)
      const [q,v] = spring(p[axis],velocity[axis],p[axis]+distance,loss,frequency,step)
      next[axis] = q
      velocity[axis] = v
    }
    next.y = Math.max(.004,next.y)
    if ((region&8) && next.x>=clearX && next.x<right && next.y>.065 && next.y<overY) next.z=Math.max(.035,next.z)
    if (guided && end===aim && (region&8) && item.approachTime>.042) {
      next.z=Math.max(near,next.z)
      next.x=Math.max(clearX,next.x)
    }
    if (next.x>=clearX && next.x<.098 && next.y<.065 && next.z<outside) {
      // Cross the last few centimetres only on the axis of our own socket.
      const aligned = guided && !item.blocked && Math.abs(next.x-item.guide.x)<.002 &&
        Math.abs(next.y-item.guide.y)<.003 && Math.abs(goalYaw-yaw)<.085 &&
        Math.abs(pitch)+Math.abs(roll)<.1
      if (!aligned) {
        if (p.z<outside-.0001 && p.y<.065) {
          next.x=p.x;next.y=p.y
          next.z=Math.min(outside,p.z+step*.82)
        } else next.z=outside
      }
    }
    if (regions(next)&region) p.copy(next)
    else {
      p.lerp(end,1-Math.exp(-36*step))
      velocity.set(0,0,0)
    }
    if (p.distanceToSquared(end)<(end===aim ? 1e-9 : .000006)) {
      p.copy(end)
      if (end!==aim || velocity.lengthSq()<.0001) velocity.set(0,0,0)
    }
    const targetPitch = tilt ? tilt+clamp(.24*velocity.y+.10*velocity.z,-.34,.32) : 0
    const targetRoll = tilt ? clamp(-.41*velocity.x+.009*swing.y,-.52,.52) : 0
    ;[pitch,swing.x] = spring(pitch,swing.x,targetPitch,wristLoss,wristRate,step)
    ;[roll,swing.z] = spring(roll,swing.z,targetRoll,wristLoss,wristRate,step)
    // Limit angular speed on a sudden reversal, while keeping the original
    // angular velocity through changes of direction.
    const nextYaw = yaw+clamp(goalYaw-yaw,-1.22,1.22)
    ;[yaw,swing.y] = spring(yaw,swing.y,nextYaw,wristLoss,wristRate,step)
  }
  if ((!guided || item.approachTime>=.145) && p.equals(aim) && Math.abs(pitch-tilt)+Math.abs(roll)+Math.abs(yaw-goalYaw)<.0006 && swing.lengthSq()<.0002) {
    pose(item,aim,goalYaw,tilt)
    velocity.set(0,0,0)
    swing.set(0,0,0)
    return false
  }
  pose(item,p,yaw,pitch,roll)
  return true
}

// The camera owns the moving screen edges. The cabinet, tray, rack and
// cable stay in model space. These are centre limits for a tumbling part.
const barriers = [
  [left,right,.035,overY],
  [left,.24,.035,.53],
  [left,clearX,front,.53],
  [clearX,.098,outside,.065]
]
function cabinet(p,v,prior) {
  for (const [lo,hi,face,top] of barriers) {
    if (p.x<=lo || p.x>=hi || p.z>=face || p.y>=top) continue
    if (prior.y>=top) {
      p.y=top
      v.y=Math.abs(v.y)*.26
      // A glancing hit on the handle must carry the part off the roof.
      v.z=Math.max(v.z,.72)
    } else if (prior.x<=lo || prior.x>=hi) {
      const sign=prior.x<=lo ? -1 : 1
      p.x=sign<0 ? lo : hi
      v.x=sign*Math.abs(v.x)*.49
    } else {
      p.z=face
      v.z=Math.abs(v.z)*.47
    }
  }
}
function scatter(item,items,flight) {
  const [w,d,h]=item.card.sizeMM.map(mm=>mm/2000)
  const radius=Math.hypot(w,d,h+.00022), sd=item.card.kind==='sd'
  const v=flight.velocity.clone()
  const p=item.next.clone(), prior=p.clone(), projected=p.clone()
  const deck=floorY+h, g=9.81
  const speed=v.length()
  let yaw=item.yaw, pitch=item.rotation.x, roll=item.rotation.z
  let spin=clamp(item.swing.y*.45+(v.x-v.z*.58)*(sd?7.4:5.8),-21,21)
  let bank=clamp(item.swing.z*.36-v.x*4,-10,10)
  let tip=clamp(item.swing.x*.36+v.z*4+speed*1.7,-8,8)
  let grounded=false, hits=0, time=0
  if (!(regions(p)&15)) {
    // Pointer up during pickup: preserve the forward impulse and the
    // lateral throw while clearing the rim and the taller record sleeves.
    const rightward=v.x>0 && (right-p.x)/v.x<.17
    const crossing=p.x<.24 || p.x+v.x*.22<.24
    if (!rightward) v.z=Math.max(v.z,(front+.018-p.z)/.22)
    v.y=Math.max(v.y,crossing?1.55:1.24)
  }

  // Lowest corner of the actual oriented box (ZXY with baked print yaw).
  function support() {
    const a=yaw+item.print,c=Math.cos(a),s=Math.sin(a)
    const x=Math.sin(roll),z=Math.cos(roll)*Math.sin(pitch)
    return w*Math.abs(x*c+z*s)+d*Math.abs(x*s-z*c)+h*Math.abs(Math.cos(roll)*Math.cos(pitch))
  }
  function separate() {
    for(const other of items){
      if (other===item || other.home.mode!=='floor') continue
      const q=other.home.p, dx=p.x-q.x,dz=p.z-q.z
      const min=radius+Math.hypot(other.home.u,other.home.v)+.0006
      const distance=Math.hypot(dx,dz)
      if(distance>=min)continue
      const nx=distance>1e-7?dx/distance:0,nz=distance>1e-7?dz/distance:1
      p.x=q.x+nx*min
      p.z=q.z+nz*min
      const toward=v.x*nx+v.z*nz
      if (toward<0) {
        v.x-=1.42*toward*nx
        v.z-=1.42*toward*nz
        spin*=.64
      }
    }
  }
  function constrain() {
    projected.copy(p)
    flight.contain(p,v,radius,grounded)
    cabinet(p,v,prior)
    if(grounded){v.y=0;p.y=deck}
  }
  // When a radial collision response is clipped by the lens boundary,
  // slide along that edge to the nearer of its two circle intersections.
  function alongEdge() {
    const blockedX=p.x-projected.x,blockedZ=p.z-projected.z
    const length=Math.hypot(blockedX,blockedZ)
    if(length<1e-7)return
    const tx=-blockedZ/length,tz=blockedX/length
    for(const other of items) {
      if (other===item || other.home.mode!=='floor') continue
      const q=other.home.p, x=p.x-q.x,z=p.z-q.z
      const min=radius+Math.hypot(other.home.u,other.home.v)+.0006
      const deficit=min*min-x*x-z*z
      if(deficit<1e-9)continue
      const dot=x*tx+z*tz, span=Math.sqrt(dot*dot+deficit)
      const side=Math.sign(dot)||Math.sign(tx*v.x+tz*v.z)||1
      for(const dir of [side,-side]) {
        p.x=q.x+x+tx*(dir*span-dot)
        p.z=q.z+z+tz*(dir*span-dot)
        constrain()
        if(Math.hypot(p.x-q.x,p.z-q.z)>=min-.0001)break
      }
    }
  }
  function advance(dt) {
    prior.copy(p)
    if (grounded) {
      // Dry friction brings a slow slide to a definite stop.
      const horizontal=Math.hypot(v.x,v.z)
      const drag=horizontal>0?Math.max(0,1-(2.05/horizontal+2.7)*dt):0
      v.x*=drag;v.z*=drag
      spin*=Math.exp(-11*dt)
    } else {
      v.y-=g*dt
      v.multiplyScalar(Math.exp(-(sd?.54:.36)*dt))
      if (!hits) {
        ;[pitch,tip]=spring(pitch,tip,.05,2.4,6,dt)
        ;[roll,bank]=spring(roll,bank,0,2.4,6,dt)
      } else {
        ;[pitch,tip]=spring(pitch,tip,0,23,27,dt)
        ;[roll,bank]=spring(roll,bank,0,23,27,dt)
      }
      spin*=Math.exp(-1.05*dt)
    }
    yaw+=spin*dt
    p.addScaledVector(v,dt)
    cabinet(p,v,prior)
    let bottom=grounded?h:support()
    if (!grounded && p.y<=floorY+bottom && v.y<=0) {
      p.y=floorY+bottom
      const impact=-v.y
      if (impact>.09) item.impact(Math.min(1,impact/2.35),'floor')
      const restitution=(sd?.43:.355)*Math.pow(.81,hits++)
      v.y=impact*restitution
      v.x*=.79;v.z*=.79
      spin*=.73
      tip=-clamp(impact*2.5,0,8)*Math.sign(pitch||1)
      bank=-clamp(impact*3,0,9)*Math.sign(roll||1)
      if(v.y<.105){
        grounded=true
        v.y=0
        p.y=deck
        pitch=roll=0
        bottom=h
      }
    }
    p.y=Math.max(p.y,floorY+bottom)
    const low=p.y-bottom<floorY+.015
    if (low) separate()
    constrain()
    if (low) alongEdge()
    p.y=Math.max(p.y,floorY+bottom)
    if (grounded && Math.hypot(v.x,v.z)<.008 && Math.abs(spin)<.1) {
      const rest=footprint(item.card,p.clone(),yaw)
      if (items.some(o=>o!==item && o.home.mode==='floor' && overlaps(rest,o.home))) return false
      item.home={...rest,mode:'floor'}
      return true
    }
    return false
  }
  return dt=>{
    time+=dt
    let stopped=false
    while(time>=1/240) {
      // Limit displacement as well as time so a fling cannot cross a key
      // or a viewport edge between two collision checks.
      const step=Math.min(1/240,.006/Math.max(.1,v.length()))
      time-=step
      if (advance(step)){stopped=true;break}
    }
    pose(item,p,yaw,pitch,roll)
    return stopped
  }
}

// Web/input passes its existing Three.Raycaster to loose.hit(raycaster).
// A positive result is {index, distance, point}, including an inserted piece
// when the exposed end is actually visible. The caller decides whether to
// grab or eject it. Do not test a second, padded box after a miss.
function picker(root, items) {
  const groups = new Set(items.map(o=>o.node))
  root.updateWorldMatrix(true,true)
  const ray = new T.Raycaster(), hits = [], center = new V()
  // Tray slots keep a steady footprint during the small hover animation.
  // On the desk the displayed pose includes support from the book, records
  // or cable. Aiming at the nominal floor point would pick through the card.
  const rest = new T.Matrix4(), offset = new T.Matrix4()
  const rotation = new T.Quaternion(), up = new V(0,1,0)
  const probe = new T.Mesh()
  function firstVisible(node) {
    if (!node.visible || groups.has(node)) return false
    if (node.isMesh && node.material.visible!==false && node.layers.test(ray.layers)) {
      hits.length = 0
      node.raycast(ray,hits)
      if (hits.length) return true
    }
    return node.children.some(firstVisible)
  }
  return source => {
    ray.ray.copy(source.ray)
    ray.near = source.near
    ray.far = source.far
    ray.camera = source.camera
    ray.layers.mask = source.layers.mask
    let result = null
    for (let index=0;index<items.length;index++) {
      const {node,state,home} = items[index]
      if (!node.visible) continue
      const fixed = state==='tray'
      node.updateWorldMatrix(true,false)
      if(fixed){
        rotation.setFromAxisAngle(up,home.yaw)
        rest.compose(home.p,rotation,node.scale).premultiply(node.parent.matrixWorld)
        center.setFromMatrixPosition(rest)
      } else center.setFromMatrixPosition(node.matrixWorld)
      if (ray.ray.distanceSqToPoint(center)>.023**2) continue
      if (fixed) offset.copy(node.matrixWorld).invert().premultiply(rest)
      node.updateWorldMatrix(false,true)
      node.traverseVisible(mesh=>{
        if (!mesh.isMesh || !mesh.material.visible || !mesh.layers.test(ray.layers)) return
        hits.length = 0
        if(fixed){
          probe.geometry=mesh.geometry
          probe.material=mesh.material
          probe.matrixWorld.multiplyMatrices(offset,mesh.matrixWorld)
          probe.raycast(ray,hits)
        }else mesh.raycast(ray,hits)
        for (const hit of hits) {
          if (hit.distance>=ray.far) continue
          ray.far=hit.distance
          result = state==='moving' || state==='held' ? null : {index,distance:hit.distance,point:hit.point}
        }
      })
    }
    if (!result) return null
    // Clear acrylic, the actual bent tubes and the record rack are physical
    // barriers too. Only test the rest of the machine on a real media hit.
    ray.far -= .000001
    return firstVisible(root) ? null : result
  }
}

export function bindLoose(root,cards,onImpact=()=>{}) {
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  // Only the compact Carry manifest owns the live media indices. A stale
  // assembly must not leave a visible but unpickable part on the tray.
  const assembly = root.getObjectByName('Carry_Assembly')
  const names = new Set(cards.map(card=>card.node))
  const orphan = assembly?.children.find(o => /^Carry_(?:SD|USB)\d+$/.test(o.name) && !names.has(o.name))
  if (orphan || names.size!==cards.length)
    throw new Error('浅盘模型和媒介清单不一致，请从同一份 Carry 组件重建整机和网页')
  const items = cards.map((card,index) => {
    const node = root.getObjectByName(card.node)
    if (!node) throw new Error('浅盘缺少 '+card.node+'，请重新组装 Carry 组件')
    const home = {...footprint(card,new V(...card.center),0),mode:'tray'}
    const guide = new V(...card.final)
    // The leading edge stops at the same depth for both lengths. Its tip
    // stays 9 mm in front of the body datum until the user lets go.
    guide.z = card.sizeMM[1]/2000+.009
    const exit = guide.clone().setZ(outside)
    const impact = (strength,target) => onImpact(strength,index,{kind:card.kind,target})
    return {node,card,home,tray:home,align:0,print:degToRad(card.angle),state:'tray',queue:[],elapsed:0,
      exit,impact,pulled:false,blocked:false,parkedBy:null,ejecting:false,
      guide,guided:false,approachTime:0,heading:0,freeYaw:0,restYaw:0,
      pointer:new V(),hand:new V(),handSpeed:new V(),
      next:home.p.clone(),rotation:new V(),yaw:0,aim:new V(),velocity:new V(),swing:new V(),hover:0,bob:0}
  })
  let hovered = -1, awake = false, fromIndex = false, hintStart = 0

  function reset(item) {
    item.next.copy(item.node.position)
    const r = item.node.rotation
    item.rotation.set(r.x,0,r.z)
    item.yaw = r.y
    item.hover = item.bob = 0
    if (items[hovered] === item) hovered = -1
    awake = true
  }
  function grip(item,pulled) {
    reset(item)
    item.pulled=pulled
    item.blocked=false
    item.parkedBy=null
    item.state = 'held'
    item.velocity.set(0,0,0)
    item.swing.set(0,0,0)
    item.aim.copy(pulled ? item.exit : portal(item.home))
    item.guided=false
    item.hand.copy(item.aim)
    item.pointer.copy(item.aim)
    item.handSpeed.set(0,0,0)
    item.heading=item.yaw
    item.gripYaw=item.yaw
    item.twist=undefined
  }
  function begin(i) {
    const item = items[i]
    if (item.state !== 'tray' && item.state !== 'floor') return false
    grip(item,false)
    lift(item)
    return true
  }
  function pull(i) {
    const item = items[i]
    if (item.state!=='inserted') return false
    grip(item,true)
    tween(item,item.exit,item.card.kind==='sd' ? .169 : .136,item.align)
    return true
  }
  function canInsert(item) {
    return !items.some(o => o!==item && o.card.kind===item.card.kind &&
      (o.state==='inserted' || o.endState==='inserted' || o.ejecting))
  }
  // Pass exactly the mode used for pointer-up: loose.drag(i, p, landing(g)).
  // Entering and leaving the port can happen even at identical hand positions.
  function drag(i,point,mode='floor',twist) {
    const item = items[i]
    if (item.state !== 'held') return
    if(item.twist!==twist){item.twist=twist;awake=true}
    const guided = mode==='insert'
    const blocked = guided && !canInsert(item)
    if (blocked!==item.blocked) {item.blocked=blocked;awake=true}
    const target = project(point,false)
    if (target.x>=clearX && target.x<.098 && target.y<.065) target.z=Math.max(outside,target.z)
    if (guided===item.guided && target.distanceToSquared(item.pointer)<1e-12) return
    if (guided!==item.guided) {
      item.guided=guided
      item.hand.copy(target)
      item.handSpeed.set(0,0,0)
      if (guided) {
        item.approachTime=0
        item.freeYaw=item.heading
        item.heading=nearestAngle(item.node.rotation.y,-item.print)
        item.swing.multiplyScalar(.28)
      } else item.heading=nearestAngle(item.node.rotation.y,item.freeYaw)
    }
    item.pointer.copy(target)
    if (!guided) item.aim.copy(target)
    awake = true
  }
  function finish(item,state) {
    item.state = 'moving'
    item.endState = state
    awake = true
    item.promise = new Promise(resolve => { item.resolve = resolve })
    return item.promise
  }
  function release(i,mode,point,flight) {
    const item = items[i]
    if (item.state !== 'held') return item.promise || Promise.resolve()
    if (mode==='floor') {
      if (!flight || flight.velocity.lengthSq()<.035**2) return letGo(item)
      // Complete a queued extraction before freeing the part. During a
      // normal drag start at the last visible pose, not at the mouse ray.
      if (!item.queue.length) reset(item)
      const p=item.next
      if (p.x>=clearX && p.x<.098 && p.y<.065 && p.z<outside)
        tween(item,p.clone().setZ(outside),.057,item.yaw)
      item.throwStep=scatter(item,items,flight)
      return finish(item,'floor')
    }
    if (item.pulled && (mode==='cancel' || mode==='insert') && canInsert(item)) {
      if (item.queue.length) {
        // Reverse the unfinished axial pull at its current depth.
        item.queue.length=0
        item.elapsed=0
        reset(item)
        seat(item,clamp((item.next.z-item.card.final[2])*2.2,.045,.14))
        return finish(item,'inserted')
      }
      mode='insert'
      item.guided=true
    }
    if (!item.queue.length) reset(item)
    if (mode === 'insert' && canInsert(item)) {
      insert(item)
      return finish(item,'inserted')
    }
    if (mode==='tray') item.home = item.tray = landing(items,item,'tray',point)
    land(item)
    return finish(item,item.home.mode)
  }
  // The third argument of release is used only for a deliberate tray return.
  // Interrupted pickups still inside the rim settle in the tray.
  function letGo(item) {
    // Dropping midway through withdrawal must first clear the socket.
    if (!(item.pulled && item.queue.length)) {
      item.queue.length=0
      item.elapsed=0
      reset(item)
    }
    const p = item.next
    const overTray = Math.abs(p.x-trayX)<.035 && Math.abs(p.z-trayZ)<.075 && p.y>=item.tray.p.y
    if (overTray) {
      if (item.home.mode!=='tray') item.home = item.tray = landing(items,item,'tray',p)
      if (Math.abs(p.x-item.home.p.x)>.00001 || Math.abs(p.z-item.home.p.z)>.00001) {
        // A pickup released before clearing the tray cannot fall through it.
        if (p.y>transferY) {
          if (p.y>=overY && p.x>laneX+.001) tween(item,portal(item.home),.10,item.home.yaw)
          tween(item,new V(p.x,transferY,p.z),.096,item.home.yaw)
        }
        tween(item,new V(item.home.p.x,item.next.y,item.home.p.z),.076,item.home.yaw)
      }
    } else {
      if (!(regions(p)&15)) clearRim(item)
      const fall = Math.sqrt(Math.max(0,2*(p.y-floorY-item.card.sizeMM[2]/2000)/9.81))
      item.restYaw = item.yaw + clamp(item.swing.y,-7,7)*Math.min(.10,fall*.5)
      item.home = landing(items,item,'floor',p)
    }
    land(item,true)
    if (!item.queue.length) {
      pose(item,item.home.p,item.home.yaw)
      item.state=item.home.mode
      return Promise.resolve()
    }
    return finish(item,item.home.mode)
  }
  // Above the shell a free fall first meets the top panel or the lip.
  // Turn that impact into a slide over the nearest edge before falling on.
  function clearRim(item) {
    const start = item.next.clone(), q = start.clone(), yaw = item.yaw
    const nearTray = Math.abs(start.x-trayX)<.058 && Math.abs(start.z-trayZ)<.098
    const top = (nearTray ? .41086275 : .38086275) + item.card.sizeMM[2]/2000
    const depth = start.y-top
    const edge = project(start,true)
    const seconds = Math.sqrt(2*depth/9.81)
    item.queue.push({seconds,run(t) {
      q.y = start.y-depth*t*t
      pose(item,q,yaw)
    },hit:Math.min(.55,seconds*3),target:'tray'})
    item.next.y=top
    item.rotation.set(0,0,0)
    const glide = edge.setY(top).distanceTo(item.next)
    tween(item,edge,Math.max(.075,glide*1.4),yaw)
  }
  function land(item,free=false) {
    const start = footprint(item.card,item.next,item.home.yaw)
    let obstacle=0,cramped=false
    if (item.home.mode==='floor') {
      for (const o of items) {
        if (o===item || o.home.mode!=='floor') continue
        if (item.home.p.distanceToSquared(o.home.p)<.056**2) cramped=true
        if (free && overlaps(start,o.home))
          obstacle=Math.max(obstacle,o.card.sizeMM[2]*.001+.0003)
      }
    }
    drop(item,item.home,k=>item.impact(k,item.home.mode),{free,cramped,obstacle})
  }
  function load(i) {
    const item = items[i]
    if (item.state==='held' || begin(i)) return release(i,'insert')
    return item.promise || Promise.resolve()
  }
  function eject(i) {
    const item = items[i]
    if (item.state !== 'inserted') return item.promise || Promise.resolve()
    reset(item)
    item.ejecting=true
    const incoming=items.find(o=>o.state==='held' && o.guided && o.card.kind===item.card.kind)
    if (incoming) {
      // Lift the waiting piece above the withdrawal path before reversing
      // the occupied socket. Keep the user's grip throughout the exchange.
      incoming.parkedBy=item
      if (!incoming.queue.length) reset(incoming)
      const hold=incoming.exit.clone().setY(.14)
      travel(incoming,hold,nearestAngle(incoming.yaw,-incoming.print))
    }
    item.align=nearestAngle(item.home.yaw,-item.print)
    tween(item,new V(...item.card.path[4]),.202,item.align)
    const tray = item.home.mode==='tray'
    const base = portal(item.home)
    if (!tray && (base.x < clearX || base.z < near)) base.z = Math.max(front,base.z)
    flight(item,{p:base,yaw:item.home.yaw,tray},true)
    land(item)
    return finish(item,item.home.mode)
  }
  function hover(index, menu = false) {
    if (index !== hovered || menu !== fromIndex) {
      hovered=index; fromIndex=menu; awake=true; hintStart=0
    }
  }
  function tick(now,dt) {
    if (!awake) return false
    awake = false
    if (!hintStart) hintStart=now
    const age=now-hintStart
    const shake=fromIndex&&!reduced?Math.sin(32*age)*(.5+.5*Math.exp(-4*age)):0
    for (const item of items) {
      if (item.throwStep && !item.queue.length) {
        if (item.throwStep(dt)) {
          item.throwStep=null
          item.state='floor'
          item.endState=null
          item.resolve()
          item.promise=item.resolve=null
        } else awake=true
        continue
      }
      if (item.ejecting && items.some(o=>o.parkedBy===item && o.queue.length)) {
        awake=true
        continue
      }
      if (item.queue.length) {
        item.elapsed += dt*(reduced ? 6 : 1)
        while (item.queue.length) {
          const step = item.queue[0]
          if (item.elapsed < step.seconds) { step.run(item.elapsed/step.seconds); break }
          item.elapsed -= step.seconds
          step.run(1)
          item.queue.shift()
          if (step.hit) item.impact(step.hit,step.target || 'slot')
        }
        if (item.queue.length) { awake=true; continue }
        item.elapsed = 0
        pose(item,item.next,item.yaw)
        if (item.throwStep) {awake=true;continue}
        if (item.state === 'moving') {
          item.state = item.endState
          if (item.ejecting) {
            item.ejecting=false
            for (const o of items) if (o.parkedBy===item) {
              o.parkedBy=null
              o.blocked=false
              o.approachTime=.145
              o.velocity.set(0,0,0)
              o.swing.set(0,0,0)
              awake=true
            }
          }
          item.endState = null
          item.resolve()
          item.promise = item.resolve = null
        }
      }
      if (item.state === 'held') {
        if (!item.parkedBy && follow(item,dt,reduced)) awake=true
      } else if (item.state === 'inserted') {
        const show=fromIndex&&item===items[hovered]
        if (show||item.peeking) {
          item.peeking=show
          item.node.position.z=item.next.z+(show?(reduced?.001:.002+.0015*shake):0)
          if (show&&!reduced) awake=true
        }
      } else {
        const hot = item===items[hovered]
        if (!hot && !item.hover && !item.bob) continue
        const phase = now*4.8+item.card.id*.74
        const target = hot ? reduced ? .002 : fromIndex ? .009 : .0055+.0008*Math.sin(phase) : 0
        ;[item.hover,item.bob] = reduced ? [target,0] : spring(item.hover,item.bob,target,18,26,dt)
        if (!hot && item.hover <= .00001) item.hover = item.bob = 0
        const wiggle=hot?shake*clamp(item.hover/.009,0,1):0
        const lean = reduced ? 0 : item.hover
        item.node.position.y = item.home.p.y+item.hover+.0016*wiggle
        item.node.rotation.set(lean*12,item.home.yaw+wiggle*.062,lean*5*Math.cos(phase)+.05*wiggle,'ZXY')
        if (item.hover && !reduced) awake=true
      }
    }
    return awake
  }
  return {hover,tick,begin,pull,drag,release,load,eject,hit:picker(root,items),state:i=>items[i].state,destination:i=>items[i].endState,node:i=>items[i].node}
}
