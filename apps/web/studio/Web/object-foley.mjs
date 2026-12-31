// Object contacts recorded with Sound. Offsets and lengths are mono PCM frames.
const cuts={
  rub:[0,17984],
  leafA:[17984,23168], leafB:[41152,25408],
  str:[66560,10688], sugi:[77248,7040],
  squeezeA:[84288,8352], squeezeB:[92640,10176],
  cushion:[102816,5632], flex:[108448,5344],
  gripA:[113792,5856], gripB:[119648,6208],
  tipA:[125856,3872], tipB:[129728,4544], wire:[134272,6528],
  sdEdge:[140800,4288], sdGrip:[145088,7552], sdLand:[152640,9120],
  usbShell:[161760,5184], usbLip:[166944,3232],
  usbGrip:[170176,10080], usbLift:[180256,8256],
  usbLand:[188512,5152], usbTap:[193664,5792]
}

// [minimum interval in seconds, trim in dB, alternate takes].
// The short contact windows in the recording peak around -21 dB RMS.
const props={
  banyan:{hover:[.53,-14,'leafA','leafB']},
  bass:{hover:[.42,-27,'str']},
  sugi:{hover:[.42,-27,'sugi']},
  cans:{pick:[.08,-8,'squeezeA','squeezeB'],drag:[.31,-18,'flex'],land:[.105,-4,'cushion']},
  jack:{pick:[.08,-12,'gripA','gripB'],land:[.086,-5,'tipA','tipB']},
  cable:{pick:[.11,-16,'wire']},
  sd:{hover:[.14,-31,'sdEdge'],pick:[.08,-12,'sdGrip'],land:[.047,-7,'sdLand']},
  usb:{hover:[.14,-30,'usbShell','usbLip'],pick:[.08,-11,'usbGrip','usbLift'],land:[.047,-6,'usbLand','usbTap']}
}

export function createObjectFoley(ctx,output,buffer){
 const history=new Map()
 let rub
 function voice(name,pan,rate){
    const [first,length]=cuts[name]
    const source=ctx.createBufferSource(),trim=ctx.createGain(),stereo=ctx.createStereoPanner()
    source.buffer=buffer
    source.playbackRate.value=rate
    stereo.pan.value=pan
    source.connect(trim).connect(stereo).connect(output)
    source.onended=()=>{
       if(rub?.source===source)rub=null
       source.disconnect();trim.disconnect();stereo.disconnect()
    }
    return {source,volume:trim.gain,balance:stereo.pan,from:first/buffer.sampleRate,duration:length/buffer.sampleRate}
 }
 // Keep one section of sliding cable under the pointer. Each motion extends
 // the same envelope. A stationary hand lets the friction decay to silence.
 function slide(now,pan,pressure){
    if(!rub||now>=rub.until){
       rub=voice('rub',pan,1)
       const {source,from,duration}=rub
       source.loop=true
       source.loopStart=from;source.loopEnd=from+duration
       rub.volume.value=0
       source.start(now,from)
    }
    const {volume,source,balance}=rub
    balance.setTargetAtTime(pan,now,.04)
    source.playbackRate.setTargetAtTime(.83+.29*pressure,now,.035)
    volume.cancelScheduledValues(now)
    volume.setTargetAtTime(.18*pressure,now,.014)
    volume.setTargetAtTime(0,now+.044,.023)
    rub.until=now+.17
    source.stop(rub.until)
    return true
 }
 return (id,action,{gain=1,pan=0,delay=0,rate=1}={})=>{
    if(!buffer||gain<=0)return false
    const at=ctx.currentTime+Math.max(0,delay)
    const balance=Math.max(-.78,Math.min(.78,pan*.76))
    if(id==='cable'&&action==='drag')return slide(at,balance,Math.min(1,gain))
    const cue=props[id]?.[action]
    if(!cue)return false
    const [gap,db,...takes]=cue
    const prev=history.get(cue)
    if(prev&&at-prev.at<gap)return false
    const take=prev?(prev.take+1)%takes.length:Math.floor(Math.random()*takes.length)
    history.set(cue,{at,take})
    const speed=Math.max(.5,Math.min(2,rate*(.98+Math.random()*.04)))
    const {source,volume,from,duration}=voice(takes[take],balance,speed)
    volume.value=Math.min(1.25,gain)*10**(db/20)
    source.start(at,from,duration)
    return true
 }
}
