import {createObjectFoley} from './object-foley.mjs'

// Captured contacts are measured from the start of their Foley bank slice,
// in ms. Use different parts of a gesture for the shell and the trailing rub.
// [cue, take, start, length, speed]
const sounds={
 hollow:['lid',0,22,85,.9], edge:['sdDrop',0,6,55,1.03],
 tongue:['align',0,6,74,.94], heel:['usbDrop',0,5,82,.92],
 felt:['touch',0,65,88,.91], lug:['wobble',2,6,72,1.07],
 rib:['sdIn',0,6,33,1.05], shell:['usbIn',0,13,62,1.14],
 snap:['release',1,5,40,.84], pin:['type',0,6,27,.92],
 catch:['usbOut',0,15,52,.92], lip:['wobble',0,6,62,.8],
 film:['shelf',0,257,197,1], ridges:['shelf',1,54,224,1],
 feltRub:['slide',0,200,184,.87], teeth:['shelf',1,267,188,1.08],
 paper:['paperLift',0,73,166,1], scuff:['slide',0,4,169,1.06],
 rail:['skate',0,312,232,1.12], brush:['cord',0,97,212,1.18],
 tug:['touch',0,0,69,1.06], steel:['align',0,21,93,1.1]
}
// A sleeve keeps the same signature on both faces. The decaying body mode
// is excited by recorded impacts, including the small returns of the hinge.
// [mode Hz, decay ms, friction, friction amount, [impact, offset ms, pressure]...]
const objects=new Map([
 [0,[610,5,'film',.61,['hollow',0,1],['tongue',27,.4]]],
 [1,[1620,2.7,'ridges',.4,['edge',0,.8],['rib',18,.64],['pin',44,.26]]],
 [2,[405,7.8,'feltRub',.72,['felt',0,.78],['lip',15,1]]],
 [3,[1050,4,'teeth',.47,['tongue',0,.75],['hollow',16,.88],['snap',48,.49],['pin',63,.22]]],
 [4,[2270,2.2,'paper',.68,['rib',0,1],['snap',7,.44]]],
 [5,[760,6,'scuff',.38,['lug',0,.79],['shell',35,.86],['tongue',56,.34]]],
 [10,[2720,1.8,'rail',.46,['pin',0,.56],['rib',12,1],['edge',32,.22]]],
 [13,[855,3.3,'brush',.32,['heel',0,1],['tongue',16,.47]]],
 [14,[3190,4.5,'steel',.36,['snap',0,.83],['catch',21,1],['pin',42,.36]]],
 [15,[1320,3.9,'tug',.42,['shell',0,.79],['lug',7,.75],['rib',38,.44]]]
])
// Same 35 ms loudness reference as Sound/design.py, before mixer output.
const actions={
 // duration ms, minimum repeat interval s, sleeve dB, portable dB, rub amount
 hover:[141,.105,-42,null,.93],
 pick:[264,.065,-29,null,1.36],
 insert:[245,.085,-22,-23,.29],
 eject:[227,.085,-24,-25,.87],
 land:[178,.042,-26,null,.12],
 flip:[213,.09,-27,-28,.92]
}
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
const vary=amount=>1+(Math.random()*2-1)*amount

function level(samples,window){
 let sum=0,max=0,peak=0
 for(let i=0;i<samples.length;i++){
    const v=samples[i],old=i>=window?samples[i-window]:0
    sum+=v*v-old*old
    max=Math.max(max,sum)
    peak=Math.max(peak,Math.abs(v))
 }
 return Math.max(Math.sqrt(max/window),peak/8,1e-7)
}

export function createMediaFoley(ctx,output,foley,bank,materials){
 const contact=createObjectFoley(ctx,output,materials)
 const pcm=foley.getChannelData(0),ms=bank.rate/1000
 const cuts=new Map(),last=new Map()
 function cut(name){
    if(!cuts.has(name)){
       const [cue,take,start,duration,speed]=sounds[name]||[name,0,0,Infinity,1]
       const [base,n]=bank.cues[cue][take]
       const x=pcm.subarray(base+Math.round(start*ms),base+Math.min(n,Math.round((start+duration)*ms)))
       cuts.set(name,{x,speed,scale:1/level(x,Math.round(ms*24))})
    }
    return cuts.get(name)
 }
 return (slot,action,opt={})=>{
    if(typeof slot==='string')return contact(slot,action,opt)
    const {gain=1,pan=0,delay=0,rate=1,side='A'}=opt
    const model=objects.get(slot)
    if(!model||!Object.hasOwn(actions,action)||gain<=0)return false
    if(slot>=10&&(action==='hover'||action==='pick'||action==='land')){
       return contact(slot===10?'sd':'usb',action,opt)
    }
    const [duration,gap,discDB,cardDB,rub]=actions[action]
    const at=ctx.currentTime+Math.max(0,delay),key=slot+action
    const dt=at-(last.get(key)??-1)
    if(dt>=0&&dt<gap)return false
    last.set(key,at)
    const [hz,decay,surface,grit,...hits]=model
    const disc=slot<6,hover=action==='hover',reverse=side==='B'
    const buffer=ctx.createBuffer(1,Math.round(ms*duration),bank.rate)
    const y=buffer.getChannelData(0)
    function layer(name,offset,weight,stretch=1,fade=1,back=false){
       const {x,speed,scale}=cut(name)
       const first=Math.round(offset*ms),step=speed*stretch*vary(.035)
       const n=Math.min(y.length-first,Math.floor((x.length-1)/step))
       const attack=ms*fade,release=ms*Math.min(23,fade*2+6)
       const volume=weight*scale*vary(.09)
       for(let i=0;i<n;i++){
          const p=(back?n-1-i:i)*step,j=p|0
          y[first+i]+=(x[j]+(x[j+1]-x[j])*(p-j))*volume*Math.min(1,i/attack,(n-1-i)/release)
       }
    }
    const eject=action==='eject',pick=action==='pick'
    const slip=action==='flip'||eject
    const speed=hover?1.18:action==='land'?.89:slip?1.08:1
    const pressure=vary(.12)*(reverse?.94:1)
    // A moving grip closes after the rub. On removal the socket lets go first.
    const lift=eject?54:pick?36:0
    for(const [name,offset,amount] of hits){
       layer(name,lift+offset*pressure/speed,amount,speed)
    }
    // Short damped resonator in parallel with the dry contact, before
    // adding friction and transport sounds. Only the object itself rings.
    const r=Math.exp(-1/(decay*ms)),k=2*r*Math.cos(2*Math.PI*hz/bank.rate)
    let prev=0,older=0
    for(let i=0;i<y.length;i++){
       const value=y[i]*(1-r)+k*prev-r*r*older
       y[i]+=2.2*(value-older)
       older=prev;prev=value
    }
    layer(surface,pick?0:hover?4:13,grit*rub,hover?1.38:pick?.83:1,6,slip)
    if(action==='insert'||action==='eject'){
       const socket=disc?'spindle':slot===10?'sd'+(slip?'Out':'In'):'usb'+(slip?'Out':'In')
       layer(socket,eject?0:24,disc?1.24:1.05,eject?1.08:1)
    }else if(action==='land'){
       layer('lid',2,.54,.96)
       layer(hits[0][0],61*vary(.16),.22,1.13)
    }else if(action==='flip'){
       layer('tongue',92*vary(.09),.58,1.1)
    }
    const source=ctx.createBufferSource(),trim=ctx.createGain(),stereo=ctx.createStereoPanner()
    source.buffer=buffer
    source.playbackRate.value=clamp(rate*vary(.027)*(reverse?1.014:1),.5,2)
    const target=10**((disc?discDB:cardDB)/20)
    trim.gain.value=clamp(gain,0,1.55)*target/level(y,Math.round(ms*35))*vary(.04)*(dt>=0&&dt<.16?.84:1)
    stereo.pan.value=clamp(pan*.76,-.78,.78)
    source.connect(trim).connect(stereo).connect(output)
    source.onended=()=>{source.disconnect();trim.disconnect();stereo.disconnect()}
    source.start(at)
    return true
 }
}
